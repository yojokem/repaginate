import { parseLocalOfficeDocument } from './index';
import { createHwp5Adapter } from './hwp5-adapter'; // 0140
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
    hwpxAdapter: createHwp5Adapter(limits), // 0140: .hwp 5.0 본문 어댑터(Worker 안에서 생성, 함수는 postMessage 불가)
  });
  ctx.postMessage(result);
};
