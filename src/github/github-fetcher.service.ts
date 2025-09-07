import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

export interface GitHubFileResponse {
  content: string;
  encoding: string;
  sha: string;
  size: number;
}

export interface GitHubFetchResult {
  content: string;
  etag: string;
  isModified: boolean;
}

@Injectable()
export class GitHubFetcherService {
  private readonly logger = new Logger(GitHubFetcherService.name);
  private readonly baseUrl = 'https://api.github.com';
  private etagCache = new Map<string, string>();

  constructor(private configService: ConfigService) {}

  /**
   * Fetch file content from GitHub repository with ETag caching
   */
  async fetchFileContent(
    owner: string,
    repo: string,
    path: string,
    ref: string = 'dev',
  ): Promise<GitHubFetchResult | null> {
    // NOTE: This legacy GitHub API method is kept for reference, but not used.
    const url = `${this.baseUrl}/repos/${owner}/${repo}/contents/${path}`;
    const cacheKey = `${owner}/${repo}/${path}@${ref}`;
    const cachedEtag = this.etagCache.get(cacheKey);

    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github.v3+json',
        'User-Agent': 'InternshipParser/1.0',
      };

      // Add GitHub token if available
      const githubToken = this.configService.get<string>('GITHUB_TOKEN');
      if (githubToken) {
        headers['Authorization'] = `token ${githubToken}`;
      }

      // Add ETag for conditional request
      if (cachedEtag) {
        headers['If-None-Match'] = cachedEtag;
      }

      // Add ref parameter
      const params = { ref };

      this.logger.log(`Fetching ${owner}/${repo}/${path}@${ref}`);

      const response = await axios.get<GitHubFileResponse>(url, {
        headers,
        params,
        validateStatus: (status) => status === 200 || status === 304,
      });

      if (response.status === 304) {
        this.logger.log(`File not modified (304): ${cacheKey}`);
        return {
          content: '',
          etag: cachedEtag || '',
          isModified: false,
        };
      }

      const etag =
        (response.headers['etag'] as string | undefined) || undefined;
      if (etag) {
        this.etagCache.set(cacheKey, etag);
      }

      // Decode Base64 content
      const content = Buffer.from(response.data.content, 'base64').toString(
        'utf-8',
      );

      this.logger.log(
        `Successfully fetched ${content.length} characters from ${cacheKey}`,
      );
      return {
        content,
        etag: etag || '',
        isModified: true,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const statusText = error.response?.statusText;
        const message = error.response?.data as
          | { message?: string }
          | string
          | undefined;
        const headers = error.response?.headers as
          | Record<string, string | undefined>
          | undefined;
        this.logger.error(`GitHub API error for ${cacheKey}:`, {
          status,
          statusText,
          message: typeof message === 'string' ? message : message?.message,
          rateLimit: {
            limit: headers?.['x-ratelimit-limit'],
            remaining: headers?.['x-ratelimit-remaining'],
            reset: headers?.['x-ratelimit-reset'],
          },
        });

        // Handle rate limiting
        if (status === 403 && headers?.['x-ratelimit-remaining'] === '0') {
          const resetHeader = headers?.['x-ratelimit-reset'];
          const resetTime = (resetHeader ? parseInt(resetHeader) : 0) * 1000;
          const waitTime = resetTime - Date.now();
          this.logger.warn(
            `Rate limit exceeded. Reset at ${new Date(resetTime).toISOString()}`,
          );

          if (waitTime > 0 && waitTime < 3600000) {
            // Wait up to 1 hour
            this.logger.log(
              `Waiting ${Math.ceil(waitTime / 1000)} seconds for rate limit reset...`,
            );
            await new Promise((resolve) => setTimeout(resolve, waitTime));
            // Retry once after waiting
            return this.fetchFileContent(owner, repo, path, ref);
          }
        }
      } else {
        this.logger.error(`Unexpected error fetching ${cacheKey}:`, error);
      }

      return null;
    }
  }

  /**
   * Fetch raw content from a public URL (e.g., raw.githubusercontent.com) with ETag caching
   */
  async fetchRaw(url: string): Promise<GitHubFetchResult | null> {
    const cacheKey = url;
    const cachedEtag = this.etagCache.get(cacheKey);

    try {
      const headers: Record<string, string> = {
        Accept: 'text/plain; charset=utf-8',
        'User-Agent': 'InternshipParser/1.0',
      };

      if (cachedEtag) {
        headers['If-None-Match'] = cachedEtag;
      }

      this.logger.log(`Fetching raw content: ${url}`);

      const response = await axios.get<string>(url, {
        headers,
        responseType: 'text',
        validateStatus: (status) => status === 200 || status === 304,
      });

      if (response.status === 304) {
        this.logger.log(`Raw content not modified (304): ${cacheKey}`);
        return {
          content: '',
          etag: cachedEtag || '',
          isModified: false,
        };
      }

      const etag = response.headers.etag as string | undefined;
      if (etag) {
        this.etagCache.set(cacheKey, etag);
      }

      const content = response.data || '';
      this.logger.log(
        `Successfully fetched ${content.length} characters from raw URL`,
      );

      return {
        content,
        etag: etag || '',
        isModified: true,
      };
    } catch (error) {
      if (axios.isAxiosError(error)) {
        this.logger.error(`Raw fetch error for ${cacheKey}:`, {
          status: error.response?.status,
          statusText: error.response?.statusText,
          message: String(error.response?.data ?? ''),
        });
      } else {
        this.logger.error(
          `Unexpected error fetching raw URL ${cacheKey}:`,
          error,
        );
      }

      return null;
    }
  }

  /**
   * Fetch SimplifyJobs Summer2026 Internships README
   */
  async fetchSimplifyJobsInternships(): Promise<GitHubFetchResult | null> {
    const RAW_URL =
      'https://raw.githubusercontent.com/SimplifyJobs/Summer2026-Internships/dev/README.md';
    return this.fetchRaw(RAW_URL);
  }

  /**
   * Clear ETag cache (useful for testing)
   */
  clearCache(): void {
    this.etagCache.clear();
    this.logger.log('ETag cache cleared');
  }

  /**
   * Get cache stats
   */
  getCacheStats(): { size: number; keys: string[] } {
    return {
      size: this.etagCache.size,
      keys: Array.from(this.etagCache.keys()),
    };
  }
}
