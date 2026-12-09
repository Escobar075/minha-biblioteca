import { SECURITY_CONFIG } from "../domain/constants.js";

const ENCRYPTED_FORMAT_ID = "minha-biblioteca-encrypted-v1";

/**
 * Criptografia e descriptografia 100% client-side usando Web Crypto API nativa
 * (PBKDF2-SHA256 + AES-256-GCM autenticado), sem dependências externas.
 */
export function isEncryptedBackup(rawContent) {
  if (!rawContent || typeof rawContent !== "string") {
    return false;
  }
  try {
    const parsed = JSON.parse(rawContent);
    return (
      Boolean(parsed) &&
      typeof parsed === "object" &&
      parsed.format === ENCRYPTED_FORMAT_ID &&
      typeof parsed.ciphertext === "string" &&
      typeof parsed.salt === "string" &&
      typeof parsed.iv === "string"
    );
  } catch {
    return false;
  }
}

export async function encryptBackupPayload(plainJsonString, password) {
  const cleanPassword = String(password || "");
  if (cleanPassword.length < SECURITY_CONFIG.MIN_BACKUP_PASSWORD_LENGTH) {
    throw new Error(
      `A senha do backup deve ter pelo menos ${SECURITY_CONFIG.MIN_BACKUP_PASSWORD_LENGTH} caracteres.`
    );
  }

  const subtle = getSubtleCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = SECURITY_CONFIG.PBKDF2_ITERATIONS;

  const aesKey = await deriveAesGcmKey(subtle, cleanPassword, salt, iterations, ["encrypt"]);
  const plainBytes = new TextEncoder().encode(String(plainJsonString || ""));
  const cipherBuffer = await subtle.encrypt({ name: "AES-GCM", iv }, aesKey, plainBytes);

  const envelope = {
    format: ENCRYPTED_FORMAT_ID,
    cipher: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    iterations,
    exportedAt: new Date().toISOString(),
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
  };

  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackupPayload(rawEnvelopeJson, password) {
  const cleanPassword = String(password || "");
  if (!cleanPassword) {
    throw new Error("Informe a senha para descriptografar o backup.");
  }

  let envelope;
  try {
    envelope = JSON.parse(rawEnvelopeJson);
  } catch {
    throw new Error("O arquivo criptografado não contém um JSON válido.");
  }

  if (
    !envelope ||
    envelope.format !== ENCRYPTED_FORMAT_ID ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    throw new Error("Formato de backup criptografado inválido ou não suportado.");
  }

  const subtle = getSubtleCrypto();
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const iterations = Number.isInteger(envelope.iterations) && envelope.iterations >= 100000
    ? envelope.iterations
    : SECURITY_CONFIG.PBKDF2_ITERATIONS;

  const aesKey = await deriveAesGcmKey(subtle, cleanPassword, salt, iterations, ["decrypt"]);

  try {
    const plainBuffer = await subtle.decrypt({ name: "AES-GCM", iv }, aesKey, ciphertext);
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error("Senha incorreta ou arquivo de backup adulterado.");
  }
}

function getSubtleCrypto() {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error(
      "Seu navegador não suporta Web Crypto API (HTTPS obrigatório para criptografia)."
    );
  }
  return crypto.subtle;
}

async function deriveAesGcmKey(subtle, password, salt, iterations, usages) {
  const keyMaterial = await subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    usages
  );
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(String(base64 || ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
