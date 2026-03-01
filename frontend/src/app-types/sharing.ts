export interface ShareFolderRequest {
  folder_path: string;
  grantee_user_id: string;
}
export interface ShareResponse {
  detail: string;
  shares_created?: number;
  shares_removed?: number;
}