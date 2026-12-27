import { parseLocalOfficeDocument } from './index';
import type { DocImportLimits } from './types';

interface WorkerRequestMessage {
  buffer: ArrayBuffer;
  filename: string;
  limits?: Partial<DocImportLimits>;
  truncateToTypstLimit?: boolean;
}

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRequestMessage>) => void) | null;
  postMessage: (msg: unknown) => void;
};

ctx.onmessage = async (ev: MessageEvent<WorkerRequestMessage>) => {
  const { buffer, filename, limits, truncateToTypstLimit } = ev.data;
  const result = await parseLocalOfficeDocument(new Uint8Array(buffer), filename, {
    limits,
    truncateToTypstLimit,
  });
  ctx.postMessage(result);
};
