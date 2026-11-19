const SENSITIVE_KEY_REGEX =
  /^(pin|pinacceso|password|passwordhash|token|accesstoken|refreshtoken|hashtoken|secret|authorization|cookie|set-cookie|cvv|cvc|tarjeta|cardnumber|stripe_secret_key|jwt_secret|csdpassword|csdkey|csdcer|keybase64|cerbase64|llaveprivada|contrasenacsd|fiscalcsdmasterkey|csdpasswordcifrado|csdkeycifrado|csdcercifrado)$/i;

const JWT_REGEX = /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const AGENT_TOKEN_REGEX = /\bgmpa_[A-Za-z0-9_-]{8,}\b/g;
const STRIPE_KEY_REGEX = /\b(sk_live_|sk_test_|whsec_|rk_live_|rk_test_)[A-Za-z0-9_]+\b/g;
const PEM_BLOCK_REGEX = /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?-----END [A-Z0-9 ]+-----/g;
const PAN_REGEX = /\b(?:\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}|\d{13,19})\b/g;
const RFC_REGEX = /\b([A-ZÑ&]{3,4})(\d{6})([A-Z0-9]{3})\b/g;

export function redactSensitiveString(input: string): string {
  return input
    .replace(PEM_BLOCK_REGEX, '[REDACTED_PEM]')
    .replace(JWT_REGEX, 'eyJ...[REDACTED_JWT]')
    .replace(AGENT_TOKEN_REGEX, 'gmpa_[REDACTED]')
    .replace(STRIPE_KEY_REGEX, '$1[REDACTED]')
    .replace(PAN_REGEX, '[REDACTED_PAN]')
    .replace(RFC_REGEX, '$1******$3');
}

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return redactSensitiveString(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }

  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_REGEX.test(key.replace(/[_-]/g, ''))) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return result;
  }

  return value;
}
