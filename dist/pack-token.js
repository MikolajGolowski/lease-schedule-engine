                                                   

/**
 * Ed25519 Pack Access Token (`OCPACK1.<payloadB64Url>.<sigB64Url>`) signer & verifier
 * using standard Web Crypto API (works natively in Cloudflare Workers & Node 24+).
 */

const TOKEN_PREFIX = "OCPACK1";
const ENC = new TextEncoder();
const DEC = new TextDecoder();

export function toBase64Url(bytes            )         {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(str        )                    {
  if (!str || !/^[A-Za-z0-9_-]+$/.test(str)) return null;
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export async function sha256Hex(input        )                  {
  const digest = await crypto.subtle.digest("SHA-256", ENC.encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

                                    
                              
                                
 

export async function generateEd25519KeyPair()                             {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
    "sign",
    "verify",
  ]))                 ;
  const pubRaw = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  const privRaw = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  return {
    publicKeySpkiB64Url: toBase64Url(pubRaw),
    privateKeyPkcs8B64Url: toBase64Url(privRaw),
  };
}

export async function signPackToken(
  payload                  ,
  privateKeyPkcs8B64Url        
)                  {
  const keyBytes = fromBase64Url(privateKeyPkcs8B64Url);
  if (!keyBytes) throw new Error("Invalid Ed25519 private key encoding.");
  const keyCopy = new Uint8Array(keyBytes.byteLength);
  keyCopy.set(keyBytes);
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    keyCopy,
    { name: "Ed25519" },
    false,
    ["sign"]
  );
  const payloadB64 = toBase64Url(ENC.encode(JSON.stringify(payload)));
  const signingInput = `${TOKEN_PREFIX}.${payloadB64}`;
  const sigBuf = await crypto.subtle.sign({ name: "Ed25519" }, privateKey, ENC.encode(signingInput));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `${signingInput}.${sigB64}`;
}

                                        
              
                             
                 
 

export async function verifyPackToken(
  token        ,
  publicKeySpkiB64Url        ,
  nowEpochSec = Math.floor(Date.now() / 1000)
)                                 {
  if (typeof token !== "string") {
    return { ok: false, error: "Token must be a string." };
  }
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== TOKEN_PREFIX) {
    return { ok: false, error: "Invalid Pack Access Token format." };
  }

  const [, payloadB64, sigB64] = parts;
  const payloadBytes = fromBase64Url(payloadB64);
  const sigBytes = fromBase64Url(sigB64);
  const pubBytes = fromBase64Url(publicKeySpkiB64Url);
  if (!payloadBytes || !sigBytes || !pubBytes || sigBytes.byteLength !== 64) {
    return { ok: false, error: "Malformed Pack Access Token signature or key." };
  }

  try {
    const pubCopy = new Uint8Array(pubBytes.byteLength);
    pubCopy.set(pubBytes);
    const sigCopy = new Uint8Array(sigBytes.byteLength);
    sigCopy.set(sigBytes);
    const publicKey = await crypto.subtle.importKey(
      "spki",
      pubCopy,
      { name: "Ed25519" },
      false,
      ["verify"]
    );
    const signingInput = `${TOKEN_PREFIX}.${payloadB64}`;
    const valid = await crypto.subtle.verify(
      { name: "Ed25519" },
      publicKey,
      sigCopy,
      ENC.encode(signingInput)
    );
    if (!valid) {
      return { ok: false, error: "Invalid Pack Access Token signature." };
    }

    const parsed = JSON.parse(DEC.decode(payloadBytes))                             ;
    if (
      parsed.v !== 1 ||
      typeof parsed.sid !== "string" ||
      typeof parsed.exp !== "number" ||
      typeof parsed.max_leases !== "number"
    ) {
      return { ok: false, error: "Invalid Pack Access Token payload." };
    }
    if (parsed.exp < nowEpochSec) {
      return { ok: false, error: "Pack Access Token has expired." };
    }
    return { ok: true, payload: parsed                     };
  } catch {
    return { ok: false, error: "Pack Access Token verification failed." };
  }
}
