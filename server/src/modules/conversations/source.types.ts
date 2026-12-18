/** A knowledge-base passage an answer was based on (shown under the reply). */
export interface MessageSource {
  documentId: string;
  title: string;
  fileName: string;
  page?: number;
}
