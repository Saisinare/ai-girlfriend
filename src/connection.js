// Identifies a visitor's internet connection without storing their IP address.

/** A keyed hash of the IP address, or null if it is unknown, as it can be during local development. */
export async function connectionId(request, secret) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) return null;
  const encode = (text) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const hash = await crypto.subtle.sign("HMAC", key, encode(networkOf(ip)));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** One home or phone can use many IPv6 addresses, which all share the first four groups. */
export function networkOf(ip) {
  if (!ip.includes(":")) return ip;
  const [start, end] = ip.toLowerCase().split("::").map((part) => (part ? part.split(":") : []));
  const groups = end ? [...start, ...Array(8 - start.length - end.length).fill("0"), ...end] : start;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}
