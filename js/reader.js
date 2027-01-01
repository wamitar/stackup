// Reads another site's public agent files: agent-manifest.json, then the network file.
const MAX = 2_000_000;

async function getJson(url, doFetch) {
  let res;
  try { res = await doFetch(url, { credentials: "omit", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) }); }
  catch { const e = new Error(`Could not read ${url}. The site may be down, or it may not let other sites read this file (no CORS header).`); e.blocked = true; throw e; }
  if (!res.ok) { const e = new Error(`${url} answered ${res.status}.`); e.status = res.status; throw e; }
  // Stop reading at the limit, so a hostile site cannot fill the visitor's memory.
  const tooBig = () => new Error(`${url} is over 2 MB, which is too large for a network file.`);
  if (Number(res.headers.get("content-length")) > MAX) { await res.body?.cancel(); throw tooBig(); }
  let text = "", size = 0; const decoder = new TextDecoder(), reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) { await reader.cancel(); throw tooBig(); }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  try { return JSON.parse(text); } catch { const e = new Error(`${url} is not JSON.`); e.status = 404; throw e; }
}

/** Turn what someone typed into an https address. */
export function toUrl(text) {
  const raw = String(text || "").trim();
  if (!raw) throw new Error("Paste the address of an agentic website.");
  let url; try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^localhost:|^[\w.-]+:\d+/i.test(raw) ? raw : `https://${raw}`); } catch { throw new Error(`“${raw}” is not a web address. Try something like https://your-site.example/`); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("Use an https address.");
  url.hash = ""; url.search = ""; url.username = ""; url.password = "";
  return url;
}

/**
 * Find and read a network from a site folder, a network URL, a page or the file itself.
 * @returns {{name, front, network, url, others}}
 */
export async function readNetwork(address, { wanted, doFetch = (...a) => fetch(...a) } = {}) {
  const url = toUrl(address), last = url.pathname.split("/").pop();
  if (/\.json$/i.test(last) && last !== "agent-manifest.json") {
    return { name: last.replace(/(\.network)?\.json$/i, ""), front: undefined, network: await getJson(url.href, doFetch), url: url.href, others: [] };
  }
  const tries = [];
  if (last === "agent-manifest.json" || /\.\w+$/.test(last)) tries.push([new URL("./", url), ""]);
  else { tries.push([new URL(url.pathname.endsWith("/") ? url.href : `${url.href}/`), ""]); if (last) tries.push([new URL("./", url), decodeURIComponent(last)]); }
  let problem;
  for (const [base, name] of tries) {
    let manifest;
    try { manifest = await getJson(new URL("agent-manifest.json", base).href, doFetch); } catch (e) { problem ||= e; continue; }
    const nets = Array.isArray(manifest.networks) ? manifest.networks.filter((n) => n?.name && n?.hocon) : [];
    if (!nets.length) throw new Error(`${new URL("agent-manifest.json", base).href} lists no networks.`);
    const entry = nets.find((n) => n.name === (wanted || name)) || (wanted || name && tries.length > 1 && nets.length > 1 ? null : nets[0]);
    if (!entry) throw new Error(`That site has no network called “${wanted || name}”. It has ${nets.map((n) => n.name).join(", ")}.`);
    const file = new URL(entry.hocon, base);
    return { name: entry.name, front: entry.front_man, network: await getJson(toUrl(file.href).href, doFetch), url: file.href, others: nets.map((n) => n.name) };
  }
  if (problem?.status) throw new Error(`Found no agent-manifest.json at ${tries.map(([b]) => b.href).join(" or ")}. Is it an open agentic website?`);
  throw problem;
}
