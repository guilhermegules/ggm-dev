import { Client } from '@notionhq/client';
import { NotionToMarkdown } from 'notion-to-md';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { isFullPage } from './notion_mapper.js';
import {
  PostService,
  handleGetPostsRequest,
  type NotionPostGateway,
} from './post_service.js';

const notionToken = defineSecret('NOTION_TOKEN');
const notionDatabaseId = defineString('NOTION_DATABASE_ID');

function createNotionGateway(token: string): NotionPostGateway {
  const notion = new Client({ auth: token });
  const n2m = new NotionToMarkdown({ notionClient: notion });

  return {
    async listPublishedPages(databaseId: string) {
      const response = await notion.databases.query({
        database_id: databaseId,
        filter: {
          property: 'Status',
          select: { equals: 'Published' },
        },
        sorts: [{ property: 'PublishedAt', direction: 'descending' }],
      });
      return response.results;
    },

    async findPublishedPageBySlug(databaseId: string, slug: string) {
      const response = await notion.databases.query({
        database_id: databaseId,
        page_size: 1,
        filter: {
          and: [
            { property: 'Status', select: { equals: 'Published' } },
            { property: 'Slug', rich_text: { equals: slug } },
          ],
        },
      });
      return response.results.find(isFullPage) ?? null;
    },

    async renderPageMarkdown(pageId: string) {
      const mdBlocks = await n2m.pageToMarkdown(pageId);
      const mdString = n2m.toMarkdownString(mdBlocks);
      return mdString.parent;
    },
  };
}

export const getPosts = onRequest(
  {
    region: 'southamerica-east1',
    memory: '256MiB',
    maxInstances: 3,
    secrets: [notionToken],
  },
  async (req, res) => {
    await handleGetPostsRequest(req, res, () => {
      const gateway = createNotionGateway(notionToken.value());
      return new PostService(gateway, notionDatabaseId.value());
    });
  },
);
