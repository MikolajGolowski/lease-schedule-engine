/**
 * Strict SSRF-safe webhook URL validator and Slack / Microsoft Teams / Generic JSON payload builders.
 * Enforces HTTPS-only, blocks private/loopback/link-local/metadata IPs, localhost, and IP obfuscation tricks.
 */

                                          
              
                         
                                           
                 
 

function parseIpv4Dotted(host        )                  {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const nums           = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    // Disallow leading zeros (octal ambiguity)
    if (p.length > 1 && p.startsWith("0")) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isBlockedIpv4(octets          )          {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmark
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedHostname(rawHost        )                {
  const host = rawHost.toLowerCase().replace(/\.$/, "");
  if (!host) return "Webhook hostname is empty.";

  // Block raw IPv6 literals entirely (including ::1, fe80::, fc00::, ::ffff:127.0.0.1)
  if (host.startsWith("[") || host.includes(":")) {
    return "IPv6 literal addresses are not permitted for webhook URLs. Use a public HTTPS domain.";
  }

  // Block integer / hex / octal IP tricks (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) {
    return "Numeric IP literals are not permitted for webhook URLs.";
  }
  if (/^0[0-7]+\./.test(host)) {
    return "Octal IP literals are not permitted for webhook URLs.";
  }

  // Block dotted IPv4 private/reserved ranges
  const ipv4 = parseIpv4Dotted(host);
  if (ipv4) {
    if (isBlockedIpv4(ipv4)) {
      return "Private, loopback, or metadata IP addresses are blocked for security.";
    }
    return "Raw IP address webhooks are not permitted. Use a public HTTPS hostname.";
  }

  // Block localhost & local/internal DNS suffixes
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host === "metadata.google.internal" ||
    host === "instance-data"
  ) {
    return "Local or internal hostnames are blocked for security.";
  }

  // Must contain a valid public TLD dot
  if (!host.includes(".") || !/^[a-z0-9.-]+$/.test(host)) {
    return "Webhook URL must use a valid public domain name.";
  }

  return null;
}

export function detectWebhookProvider(url     )                                {
  const host = url.hostname.toLowerCase();
  if (host === "hooks.slack.com" || host.endsWith(".slack.com")) return "slack";
  if (
    host.endsWith(".webhook.office.com") ||
    host.endsWith(".logic.azure.com") ||
    host.endsWith(".powerplatform.com")
  ) {
    return "teams";
  }
  return "generic";
}

export function validateWebhookUrl(rawUrl         )                          {
  if (typeof rawUrl !== "string") {
    return { ok: false, error: "Webhook URL must be a string." };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Webhook URL is required." };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: "Webhook URL exceeds 512 characters." };
  }

  let parsed     ;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Webhook URL is not a valid URL." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook URL must use https://." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "Webhook URL must not include embedded credentials." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, error: "Webhook URL must use standard HTTPS port 443." };
  }

  const hostError = isBlockedHostname(parsed.hostname);
  if (hostError) {
    return { ok: false, error: hostError };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    provider: detectWebhookProvider(parsed),
  };
}

                                      
                                                                     
                       
                     
                          
                   
                    
                         
                     
                  
                         
 

export function formatWebhookPayload(
  provider                               ,
  msg                     
)                          {
  const headline =
    msg.event_type === "test_ping"
      ? `[OptionClock Test] Webhook connected for ${msg.lease_name}`
      : msg.is_escalation
        ? `[OptionClock ESCALATION] ${msg.lease_name} — ${msg.milestone_label} due ${msg.due_date} (${msg.days_left}d left)`
        : `[OptionClock Alert] ${msg.lease_name} — ${msg.milestone_label} due ${msg.due_date} (${msg.days_left}d left)`;

  const actionLine = `Owner: ${msg.owner_name} · Confirm sign-off: ${msg.ack_url}`;

  if (provider === "slack") {
    return {
      text: `${headline}\n${actionLine}`,
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*${headline}*\n${actionLine}`,
          },
        },
      ],
    };
  }

  if (provider === "teams") {
    return {
      "@type": "MessageCard",
      "@context": "https://schema.org/extensions",
      summary: headline,
      themeColor: msg.is_escalation ? "9A3412" : "14532D",
      title: headline,
      text: actionLine,
      potentialAction: [
        {
          "@type": "OpenUri",
          name: "Confirm Sign-Off",
          targets: [{ os: "default", uri: msg.ack_url }],
        },
      ],
    };
  }

  return {
    source: "optionclock",
    operator: "techrelis Sp. z o.o.",
    contact: "mikolaj@techrelis.com",
    ...msg,
    summary: headline,
  };
}
