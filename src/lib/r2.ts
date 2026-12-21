import crypto from "node:crypto";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
  originalsBucketName: string;
}

const R2_REGION = "auto";
const R2_SERVICE = "s3";

export function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
    return null;
  }

  const originalsBucketName =
    process.env.R2_ORIGINALS_BUCKET_NAME?.trim() || bucketName;

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicUrl,
    originalsBucketName
  };
}

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function getSigningKey(secretAccessKey: string, dateStamp: string): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, R2_REGION);
  const kService = hmacSha256(kRegion, R2_SERVICE);
  return hmacSha256(kService, "aws4_request");
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8)
  };
}

function awsUriEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export function encodeS3Key(key: string): string {
  return key
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => awsUriEncode(segment))
    .join("/");
}

export function getR2EndpointHost(accountId: string): string {
  return `${accountId}.r2.cloudflarestorage.com`;
}

export async function putObjectToR2(params: {
  config: R2Config;
  bucket: string;
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}): Promise<void> {
  const { config, bucket, key, body, contentType, cacheControl } = params;
  const host = getR2EndpointHost(config.accountId);
  const encodedKey = encodeS3Key(key);
  const canonicalUri = `/${awsUriEncode(bucket)}/${encodedKey}`;
  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const payloadHash = sha256Hex(body);
  const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`;

  const headersToSign: Record<string, string> = {
    "content-type": contentType,
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate
  };
  if (cacheControl) {
    headersToSign["cache-control"] = cacheControl;
  }

  const sortedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((name) => `${name}:${headersToSign[name].trim()}\n`)
    .join("");
  const signedHeaders = sortedHeaderNames.join(";");

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join("\n");

  const signingKey = getSigningKey(config.secretAccessKey, dateStamp);
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const fetchHeaders: Record<string, string> = {
    Authorization: authorization,
    "Content-Type": contentType,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate
  };
  if (cacheControl) {
    fetchHeaders["Cache-Control"] = cacheControl;
  }

  const url = `https://${host}${canonicalUri}`;
  const response = await fetch(url, {
    method: "PUT",
    headers: fetchHeaders,
    body: new Uint8Array(body)
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `R2 upload failed (${response.status}): ${errText.slice(0, 200) || response.statusText}`
    );
  }
}

export function presignR2GetUrl(params: {
  config: R2Config;
  bucket: string;
  key: string;
  expiresSeconds?: number;
  downloadFilename?: string;
}): string {
  const { config, bucket, key, expiresSeconds = 600, downloadFilename } = params;
  const host = getR2EndpointHost(config.accountId);
  const encodedKey = encodeS3Key(key);
  const canonicalUri = `/${awsUriEncode(bucket)}/${encodedKey}`;
  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`;

  const queryParams: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${config.accessKeyId}/${credentialScope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(Math.max(1, Math.min(expiresSeconds, 604800))),
    "X-Amz-SignedHeaders": "host"
  };

  if (downloadFilename) {
    const safeName = downloadFilename.replace(/[^a-zA-Z0-9._-]/g, "_");
    queryParams["response-content-disposition"] = `attachment; filename="${safeName}"`;
  }

  const canonicalQueryString = Object.keys(queryParams)
    .sort()
    .map((k) => `${awsUriEncode(k)}=${awsUriEncode(queryParams[k])}`)
    .join("&");

  const canonicalRequest = [
    "GET",
    canonicalUri,
    canonicalQueryString,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD"
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join("\n");

  const signingKey = getSigningKey(config.secretAccessKey, dateStamp);
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

export async function deleteObjectFromR2(params: {
  config: R2Config;
  bucket: string;
  key: string;
}): Promise<void> {
  const { config, bucket, key } = params;
  const host = getR2EndpointHost(config.accountId);
  const encodedKey = encodeS3Key(key);
  const canonicalUri = `/${awsUriEncode(bucket)}/${encodedKey}`;
  const { amzDate, dateStamp } = formatAmzDate(new Date());
  const payloadHash = sha256Hex("");
  const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`;

  const headersToSign: Record<string, string> = {
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate
  };

  const sortedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((name) => `${name}:${headersToSign[name].trim()}\n`)
    .join("");
  const signedHeaders = sortedHeaderNames.join(";");

  const canonicalRequest = [
    "DELETE",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join("\n");

  const signingKey = getSigningKey(config.secretAccessKey, dateStamp);
  const signature = crypto
    .createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}`;
  const response = await fetch(url, {
    method: "DELETE",
    headers: {
      Authorization: authorization,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate
    }
  });

  if (!response.ok && response.status !== 404) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `R2 delete failed (${response.status}): ${errText.slice(0, 200) || response.statusText}`
    );
  }
}
