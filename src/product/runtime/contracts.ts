import type { Command, DeviceSpec } from '../assembly/types';

/** Opaque provider revision; changes with capabilities/spec, never with values. */
export type DeviceRevision = string | number;
export type ObservedValue = string | number | boolean;
export type ConnectionStatus = 'connecting' | 'syncing' | 'ready' | 'disconnected' | 'error';
export type DeviceDescriptor = {
  id: string;
  name: string;
  spec: DeviceSpec;
  revision: DeviceRevision;
  available: boolean;
  /** Only known, contract-valid observations; defaults are not observations. */
  values: Record<string, ObservedValue>;
  /** Optional per-field observation timestamps in ms, from one device clock. */
  observedAt?: Record<string, number>;
};
export type ConnectionRequest = { deviceId: string; revision: DeviceRevision; command: Command };
/** Acceptance only; never an observation or proof of physical completion. */
export type CommandReceipt = { accepted: true; [key: string]: unknown };
export type CommandRejection = { accepted: false; code?: string; message?: string };
export type ConnectionEvent =
  | { type: 'status'; status: ConnectionStatus; message?: string }
  | { type: 'devices'; devices: DeviceDescriptor[] };
export type LiveConnection = {
  connect(): void | Promise<void>;
  disconnect(): void | Promise<void>;
  subscribe(listener: (event: ConnectionEvent) => void): () => void;
  execute(request: ConnectionRequest): Promise<CommandReceipt | CommandRejection>;
};
export type RequestStatus = 'queued' | 'pending' | 'accepted' | 'observed' | 'superseded' | 'unknown' | 'failed';
export type RequestState = {
  id: number;
  status: RequestStatus;
  /** Missing for malformed input or an unknown device (no trusted revision). */
  request?: ConnectionRequest;
  code?: string;
  message?: string;
  receipt?: CommandReceipt;
};
export type LiveSnapshot = {
  status: ConnectionStatus;
  devices: DeviceDescriptor[];
  requests: Record<string, RequestState>;
};
export type DispatchInput = Command & { deviceId: string };
export type RuntimeTimers = {
  setTimeout(callback: () => void, timeoutMs: number): unknown;
  clearTimeout(handle: unknown): void;
};
export type LiveRuntimeOptions = {
  connection: LiveConnection;
  timeoutMs?: number;
  onChange?: (snapshot: LiveSnapshot) => void;
  timers?: RuntimeTimers;
};
export type LiveRuntime = {
  start(): Promise<void>;
  dispose(): void;
  getSnapshot(): LiveSnapshot;
  dispatch(input: DispatchInput): Promise<RequestState>;
};
