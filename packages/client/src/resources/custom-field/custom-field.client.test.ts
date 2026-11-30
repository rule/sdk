import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RuleApiError } from '../../errors.js';

import {
  createMockErrorResponse,
  createMockFetch,
  createMockResponse,
  createMockTransport,
  type MockFetch,
} from '../../core/mock-fetch.js';
import { CustomFieldClient } from './custom-field.client.js';

const WIRE_GROUP = {
  id: 1,
  name: 'Booking',
  created_at: '2024-01-01 10:00:00',
  updated_at: '2024-01-02 10:00:00',
  fields: [
    { id: 10, name: 'FirstName', type: 'text' },
    { id: 11, name: 'LastName',  type: 'text' },
  ],
};

function createClient(fetchMock: MockFetch): CustomFieldClient {
  return new CustomFieldClient(createMockTransport(fetchMock));
}

describe('CustomFieldClient', () => {
  let fetchMock: MockFetch;

  beforeEach(() => {
    fetchMock = createMockFetch();
  });

  describe('listGroups', () => {
    it('GETs v2 /customizations and returns CustomFieldGroup[]', async () => {
      fetchMock.mockResolvedValueOnce(
        createMockResponse({
          groups: [WIRE_GROUP, { id: 2, name: 'Order', fields: [] }],
        })
      );
      const client = createClient(fetchMock);

      const result = await client.listGroups();

      expect(result).toHaveLength(2);
      expect(result[0]!.name).toBe('Booking');
      expect(result[0]!.createdAt).toBe('2024-01-01 10:00:00');
      expect(result[0]!.fields).toHaveLength(2);
      expect(result[0]!.fields[0]!.name).toBe('FirstName');
      // no snake_case fields
      expect(result[0]).not.toHaveProperty('created_at');

      expect(fetchMock.mock.calls[0]![0]).toBe('https://app.rule.io/api/v2/customizations');
    });

    it('appends ?limit=N when specified', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse({ groups: [WIRE_GROUP] }));
      const client = createClient(fetchMock);

      await client.listGroups({ limit: 10 });

      expect(fetchMock.mock.calls[0]![0]).toBe('https://app.rule.io/api/v2/customizations?limit=10');
    });

    it('appends ?page=N&limit=N when both are specified', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse({ groups: [WIRE_GROUP] }));
      const client = createClient(fetchMock);

      await client.listGroups({ page: 2, limit: 10 });

      expect(fetchMock.mock.calls[0]![0]).toBe(
        'https://app.rule.io/api/v2/customizations?page=2&limit=10'
      );
    });

    it('returns empty array when none exist', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse({ groups: [] }));
      const client = createClient(fetchMock);

      expect(await client.listGroups()).toEqual([]);
    });
  });

  describe('iterateGroupsPages', () => {
    const BASE = 'https://app.rule.io/api/v2/customizations';
    const g = (id: number) => ({ id, name: `G${id}`, fields: [] });
    const page = (...ids: number[]) => createMockResponse({ groups: ids.map(g) });

    async function collectPages(
      client: CustomFieldClient,
      params?: Parameters<CustomFieldClient['iterateGroupsPages']>[0]
    ): Promise<number[][]> {
      const pages: number[][] = [];

      for await (const groups of client.iterateGroupsPages(params)) {
        pages.push(groups.map((group) => group.id));
      }

      return pages;
    }

    const requestedUrls = () => fetchMock.mock.calls.map((call) => call[0]);

    it('requests successive pages with an explicit limit until a short page', async () => {
      fetchMock
        .mockResolvedValueOnce(page(1, 2))
        .mockResolvedValueOnce(page(3, 4))
        .mockResolvedValueOnce(page(5));
      const client = createClient(fetchMock);

      expect(await collectPages(client, { limit: 2 })).toEqual([[1, 2], [3, 4], [5]]);
      expect(requestedUrls()).toEqual([
        `${BASE}?page=1&limit=2`,
        `${BASE}?page=2&limit=2`,
        `${BASE}?page=3&limit=2`,
      ]);
    });

    it('sends limit=100 when no limit is given', async () => {
      fetchMock.mockResolvedValueOnce(page(1));
      const client = createClient(fetchMock);

      await collectPages(client);

      expect(requestedUrls()).toEqual([`${BASE}?page=1&limit=100`]);
    });

    it('caps limit at the API maximum of 100', async () => {
      fetchMock.mockResolvedValueOnce(page(1));
      const client = createClient(fetchMock);

      await collectPages(client, { limit: 500 });

      expect(requestedUrls()).toEqual([`${BASE}?page=1&limit=100`]);
    });

    it('starts from params.page', async () => {
      fetchMock.mockResolvedValueOnce(page(1));
      const client = createClient(fetchMock);

      await collectPages(client, { page: 3, limit: 2 });

      expect(requestedUrls()).toEqual([`${BASE}?page=3&limit=2`]);
    });

    it('terminates when the API ignores `page` and keeps returning the same full page (regression)', async () => {
      // Every request, whatever its page, returns the same full page. Before
      // the fix this looped forever.
      fetchMock.mockImplementation(() => Promise.resolve(page(1, 2)));
      const client = createClient(fetchMock);

      expect(await collectPages(client, { limit: 2 })).toEqual([[1, 2]]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('terminates when out-of-range pages repeat the last page', async () => {
      fetchMock.mockImplementation((input) => {
        const n = Number(new URL(String(input)).searchParams.get('page'));

        return Promise.resolve(n === 1 ? page(1, 2) : page(3, 4));
      });
      const client = createClient(fetchMock);

      expect(await collectPages(client, { limit: 2 })).toEqual([[1, 2], [3, 4]]);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it('skips groups already yielded but keeps paginating while pages bring new groups', async () => {
      // e.g. a group created mid-iteration shifts group 2 onto page 2
      fetchMock
        .mockResolvedValueOnce(page(1, 2))
        .mockResolvedValueOnce(page(2, 3))
        .mockResolvedValueOnce(page(4));
      const client = createClient(fetchMock);

      expect(await collectPages(client, { limit: 2 })).toEqual([[1, 2], [3], [4]]);
    });

    it('ends after a full last page once the next page is empty', async () => {
      fetchMock.mockResolvedValueOnce(page(1, 2)).mockResolvedValueOnce(page());
      const client = createClient(fetchMock);

      expect(await collectPages(client, { limit: 2 })).toEqual([[1, 2], []]);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('yields one empty page for an account without groups', async () => {
      fetchMock.mockResolvedValueOnce(page());
      const client = createClient(fetchMock);

      expect(await collectPages(client)).toEqual([[]]);
    });

    it('fetches every page through the public listGroups() primitive', async () => {
      fetchMock.mockResolvedValueOnce(page(1, 2)).mockResolvedValueOnce(page(3));
      const client = createClient(fetchMock);
      const spy = vi.spyOn(client, 'listGroups');

      await client.listAllGroups({ limit: 2 });

      expect(spy.mock.calls).toEqual([[{ page: 1, limit: 2 }], [{ page: 2, limit: 2 }]]);
    });
  });

  describe('listAllGroups', () => {
    it('collects all groups from all pages', async () => {
      const g2 = { ...WIRE_GROUP, id: 2, name: 'Order' };

      fetchMock
        .mockResolvedValueOnce(createMockResponse({ groups: [WIRE_GROUP, g2] }))
        .mockResolvedValueOnce(createMockResponse({ groups: [] }));
      const client = createClient(fetchMock);

      const result = await client.listAllGroups({ limit: 2 });

      expect(result.map((g) => g.id)).toEqual([1, 2]);
    });
  });

  describe('getGroupById', () => {
    it('GETs v2 /customizations/:id and returns camelCase entity', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse(WIRE_GROUP));
      const client = createClient(fetchMock);

      const result = await client.getGroupById(1);

      expect(result).not.toBeNull();
      expect(result!.id).toBe(1);
      expect(result!.name).toBe('Booking');
      expect(result!.createdAt).toBe('2024-01-01 10:00:00');
      expect(result!.fields[0]!.name).toBe('FirstName');
      expect(result).not.toHaveProperty('created_at');

      expect(fetchMock.mock.calls[0]![0]).toBe('https://app.rule.io/api/v2/customizations/1');
    });

    it('returns null on 404', async () => {
      fetchMock.mockResolvedValueOnce(createMockErrorResponse({}, 404));
      const client = createClient(fetchMock);

      expect(await client.getGroupById(999)).toBeNull();
    });

    it('rethrows non-404 errors', async () => {
      fetchMock.mockResolvedValueOnce(createMockErrorResponse({}, 401));
      const client = createClient(fetchMock);

      await expect(client.getGroupById(1)).rejects.toBeInstanceOf(RuleApiError);
    });
  });

  describe('getGroupByName', () => {
    it('GETs v2 /customizations/:name and returns camelCase entity', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse(WIRE_GROUP));
      const client = createClient(fetchMock);

      const result = await client.getGroupByName('Booking');

      expect(result?.id).toBe(1);
      expect(fetchMock.mock.calls[0]![0]).toBe('https://app.rule.io/api/v2/customizations/Booking');
    });

    it('URL-encodes names with spaces', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse(WIRE_GROUP));
      const client = createClient(fetchMock);

      await client.getGroupByName('My Group');

      expect(fetchMock.mock.calls[0]![0]).toBe(
        'https://app.rule.io/api/v2/customizations/My%20Group'
      );
    });

    it('returns null on 404', async () => {
      fetchMock.mockResolvedValueOnce(createMockErrorResponse({}, 404));
      const client = createClient(fetchMock);

      expect(await client.getGroupByName('NonExistent')).toBeNull();
    });
  });

  describe('createGroups', () => {
    it('POSTs to v2 /customizations with fields array and returns void', async () => {
      fetchMock.mockResolvedValueOnce(createMockResponse({ message: 'Success' }));
      const client = createClient(fetchMock);

      const result = await client.createGroups([
        { key: 'Booking.FirstName', type: 'text' },
        { key: 'Booking.LastName' },
      ]);

      expect(result).toBeUndefined();

      const [url, init] = fetchMock.mock.calls[0]!;

      expect(url).toBe('https://app.rule.io/api/v2/customizations');
      expect((init as RequestInit).method).toBe('POST');

      const body = JSON.parse((init as RequestInit).body as string);

      expect(body.fields).toEqual([
        { key: 'Booking.FirstName', type: 'text' },
        { key: 'Booking.LastName' },
      ]);
    });
  });

});
