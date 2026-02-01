import { createAgent } from '@lucid-agents/core';
import { http } from '@lucid-agents/http';
import { createAgentApp } from '@lucid-agents/hono';
import { payments, paymentsFromEnv } from '@lucid-agents/payments';
import { z } from 'zod';

const GITHUB_API = 'https://api.github.com';
const headers = { Accept: 'application/vnd.github.v3+json', 'User-Agent': 'github-trending-agent' };

const agent = await createAgent({
  name: 'github-trending-agent',
  version: '1.0.0',
  description: 'GitHub trending repos, search, and repo details — see what developers are building.',
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

addEntrypoint({
  key: 'health',
  description: 'Health check (FREE)',
  input: z.object({}),
  price: { amount: 0 },
  handler: async () => ({ ok: true, version: '1.0.0' }),
});

addEntrypoint({
  key: 'trending',
  description: 'Trending repos (recently created with high stars)',
  input: z.object({
    language: z.string().optional().describe('Filter by language'),
    since: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
  }),
  price: { amount: 1000 },
  handler: async ({ language, since }) => {
    const days = { daily: 1, weekly: 7, monthly: 30 }[since];
    const date = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];
    let q = `created:>${date} stars:>10`;
    if (language) q += ` language:${language}`;
    
    const res = await fetch(`${GITHUB_API}/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=15`, { headers });
    if (!res.ok) throw new Error('GitHub API error');
    const data = await res.json();
    return {
      repos: data.items.map((r: any) => ({
        name: r.full_name, description: r.description?.slice(0, 150),
        stars: r.stargazers_count, forks: r.forks_count, language: r.language, url: r.html_url,
      })),
    };
  },
});

addEntrypoint({
  key: 'search',
  description: 'Search repositories',
  input: z.object({
    query: z.string(),
    limit: z.number().min(1).max(20).default(10),
  }),
  price: { amount: 1000 },
  handler: async ({ query, limit }) => {
    const res = await fetch(`${GITHUB_API}/search/repositories?q=${encodeURIComponent(query)}&sort=stars&per_page=${limit}`, { headers });
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    return {
      results: data.items.map((r: any) => ({
        name: r.full_name, description: r.description?.slice(0, 150),
        stars: r.stargazers_count, language: r.language, url: r.html_url,
      })),
    };
  },
});

addEntrypoint({
  key: 'repo',
  description: 'Get repo details',
  input: z.object({
    owner: z.string(),
    name: z.string(),
  }),
  price: { amount: 1000 },
  handler: async ({ owner, name }) => {
    const res = await fetch(`${GITHUB_API}/repos/${owner}/${name}`, { headers });
    if (!res.ok) throw new Error('Repo not found');
    const r = await res.json();
    return {
      name: r.full_name, description: r.description,
      stars: r.stargazers_count, forks: r.forks_count, watchers: r.watchers_count,
      language: r.language, topics: r.topics, openIssues: r.open_issues_count,
      license: r.license?.spdx_id, createdAt: r.created_at, url: r.html_url,
    };
  },
});

addEntrypoint({
  key: 'top',
  description: 'Top repos by language',
  input: z.object({
    language: z.string(),
    limit: z.number().min(1).max(20).default(10),
  }),
  price: { amount: 1500 },
  handler: async ({ language, limit }) => {
    const res = await fetch(`${GITHUB_API}/search/repositories?q=language:${language}&sort=stars&order=desc&per_page=${limit}`, { headers });
    if (!res.ok) throw new Error('Search failed');
    const data = await res.json();
    return {
      language,
      repos: data.items.map((r: any) => ({
        name: r.full_name, description: r.description?.slice(0, 150), stars: r.stargazers_count, url: r.html_url,
      })),
    };
  },
});

const port = parseInt(process.env.PORT || '3000');
console.log(`🐙 GitHub Trending Agent on port ${port}`);
export default { port, fetch: app.fetch };
