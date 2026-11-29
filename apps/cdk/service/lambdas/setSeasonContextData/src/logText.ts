// The handler logs a kept dataset as `Kept the previous <dataset>: <reason>`,
// and the soft-failure metric filter in ../index.ts counts lines containing
// this text. One constant keeps the two from drifting apart. No imports, so
// the CDK wrapper can load it without the handler's AWS clients.
export const KEPT_PREVIOUS = "Kept the previous";
