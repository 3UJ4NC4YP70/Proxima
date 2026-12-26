/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/** Browser-safe GitHub repository metadata. Never include tokens here. */
export type GithubRepository = {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  url: string;
  description: string | null;
  defaultBranch: string | null;
  updatedAt: string | null;
};

/** The only repository field needed to bind an isolated workspace operation. */
export type GithubRepositoryReference = Pick<GithubRepository, "fullName">;

/** Browser-safe connection state; credentials stay on the server. */
export type GithubConnectorStatus = {
  configured: boolean;
  connected: boolean;
  login: string | null;
};
