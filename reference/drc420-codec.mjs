/**
 * DRC-420 payloads (spec.md §3, docs/INDEXING.md §3). A DRC-420 op is an inscription whose body
 * passes the strict JSON profile and has `p: "drc-420"` and `op: "deploy"` or `op: "mint"`.
 *
 * This file only decides whether one body is a well-formed op and what it says. Whether the op is
 * *valid* (it must be bound, it must spend the source, it must pay) is the indexer's job (apply.mjs),
 * because that needs facts from the transaction.
 */
import { parseBody, isInscriptionId, has, codePoints } from "./json-profile.mjs";

export const MARKER = "drc-420";
/** Largest accepted body. A real op is ~150 bytes, and a committed single-transaction reveal carries about 1,270 payload bytes (docs/committed-envelope.md). */
export const MAX_PAYLOAD = 1024;
/** `max` is 1 … 2^32 − 1, so an edition number is always a u32. */
export const MAX_SUPPLY = 4294967295;
/** `price` is in koinu (1 DOGE = 100,000,000 koinu): 0 … 2^53 − 1 (the JSON profile's integer limit, ~90,071,992 DOGE). */
export const MAX_PRICE = Number.MAX_SAFE_INTEGER;
export const MAX_NAME = 128;
/** The only gate. Any other `gate` value makes a deploy invalid (fail closed, never open). */
export const GATES = ["dogemap"];

/** Media types, same rule as ÐMaps claims: `application/json…` or `text/plain…`. */
export function mediaTypeOk(contentType) {
  return typeof contentType === "string" && (contentType.startsWith("application/json") || contentType.startsWith("text/plain"));
}

/**
 * @param body bytes or string: the complete inscription body
 * @param contentType the inscription's content type string (or null)
 * @returns
 *   { ok:true, op:"deploy", id, max, price, gate, name }   gate is "open" or "dogemap"; name is a string or null
 *   { ok:true, op:"mint", id }
 *   { ok:false, why }
 */
export function parseOp(body, contentType) {
  if (!mediaTypeOk(contentType)) return { ok: false, why: "media_type" };
  const r = parseBody(body, MAX_PAYLOAD);
  if (!r.ok) return r;
  const v = r.value;
  if (v.p !== MARKER) return { ok: false, why: "p" };
  if (v.op !== "deploy" && v.op !== "mint") return { ok: false, why: "op" };
  if (!isInscriptionId(v.id)) return { ok: false, why: "id" };
  if (v.op === "mint") return { ok: true, op: "mint", id: v.id };

  if (!Number.isInteger(v.max) || v.max < 1 || v.max > MAX_SUPPLY) return { ok: false, why: "max" };
  if (!Number.isInteger(v.price) || v.price < 0 || v.price > MAX_PRICE) return { ok: false, why: "price" };
  let name = null;
  if (has(v, "name")) {
    if (typeof v.name !== "string" || v.name.length === 0 || codePoints(v.name) > MAX_NAME) return { ok: false, why: "name" };
    name = v.name;
  }
  let gate = "open";
  if (has(v, "gate")) {
    if (typeof v.gate !== "string" || !GATES.includes(v.gate)) return { ok: false, why: "gate" };
    gate = v.gate;
  }
  return { ok: true, op: "deploy", id: v.id, max: v.max, price: v.price, gate, name };
}
