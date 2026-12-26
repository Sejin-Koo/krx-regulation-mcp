// 조문 속 그림 처리 시험(네트워크 없음): node scripts/test_pictures.js
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { TRANSCRIBED, attachPictures, inlinePictures, pictureUrl } from "../lib/pictures.js";
import { parseRule } from "../lib/articles.js";

const gif = (s) => Buffer.from("GIF89a" + s);
const res = (b, status = 200) => ({ ok: status === 200, status, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) });
const page = (src) => `<div class="innerbody"><p><a name="bon1"><strong>제1조(가격)</strong></a> 다음 식으로 한다.</p><p>1. 3년<br><img src="${src}" align=""/></p><p>2. 끝</p></div>`;
const known = gif("known"), other = gif("other");
const sha = createHash("sha256").update(known).digest("hex");
TRANSCRIBED[sha] = { kind: "산식", lines: ["P = a/b", "| x | y |"] };
let calls = 0;
const get = (files) => async (u) => { calls++; const f = files[u.split("/").pop()]; if (f instanceof Error) throw f; return f ? res(f) : res(Buffer.from("no"), 404); };
let n = 0; const ok = (name) => { n++; console.log("ok", name); };

// 옮긴 글이 있는 그림: 줄이 나뉘어 들어가고 그림이 붙는다
let r = await inlinePictures(page("../../dataFile/law/img/a.gif"), get({ "a.gif": known }));
let t = parseRule(r.html).articles[0].text;
assert.match(t, /원본 그림과 대조해 글로 옮김\]\nP = a\/b\n\| x \| y \|\n\[그림 [0-9a-f]{8} 끝\]\n2\. 끝/);
let c = attachPictures(t, r.pictures);
assert.equal(c.length, 2); assert.equal(c[1].mimeType, "image/gif"); assert.equal(Buffer.from(c[1].data, "base64").equals(known), true);
assert.doesNotMatch(c[0].text, /⚠/); ok("옮긴 글 + 그림");

// 이름만 바뀐 같은 그림은 조문 글이 같다(개정안 비교에 가짜 변경이 생기지 않음)
const r2 = await inlinePictures(page("../../dataFile/law/img/b.gif"), get({ "b.gif": known }));
assert.equal(parseRule(r2.html).articles[0].text, t); ok("이름만 바뀐 그림");

// 내용이 바뀐 그림: 옛 글을 쓰지 않고 그림과 ⚠만
const r3 = await inlinePictures(page("../../dataFile/law/img/c.gif"), get({ "c.gif": other }));
const t3 = parseRule(r3.html).articles[0].text;
assert.doesNotMatch(t3, /P = a\/b/); assert.notEqual(t3, t);
const c3 = attachPictures(t3, r3.pictures);
assert.equal(c3.length, 2); assert.match(c3[0].text, /추측하지 말고/); assert.match(c3[0].text, /dataFile\/law\/img\/c\.gif/); ok("바뀐 그림");

// 못 받은 그림: 오류로 끝나지 않고 주소를 알린다. 실패는 기억하지 않는다
for (const f of [undefined, new Error("끊김"), Buffer.from("<html>안내</html>")]) {
  const x = await inlinePictures(page("../../dataFile/law/img/d.gif"), get({ "d.gif": f }));
  const tx = parseRule(x.html).articles[0].text;
  assert.match(tx, /받지 못함\(.+\): https:\/\/rule\.krx\.co\.kr\/dataFile\/law\/img\/d\.gif/);
  assert.equal(attachPictures(tx, x.pictures).length, 1);
}
ok("못 받은 그림");

// 응답에 실리지 않은 그림은 붙이지 않고, 그림이 없는 규정은 받지 않으며, 다른 사이트 주소는 받지 않는다
assert.equal(attachPictures("제2조 본문", r.pictures).length, 1);
calls = 0; const plain = page("x").replace(/<img[^>]*>/, "");
assert.equal((await inlinePictures(plain, get({}))).html, plain); assert.equal(calls, 0);
assert.equal(pictureUrl("https://example.com/dataFile/a.gif"), null);
await inlinePictures(page("../../dataFile/law/img/a.gif"), get({ "a.gif": known })); assert.equal(calls, 0); ok("필요한 그림만");

for (const [k, v] of Object.entries(TRANSCRIBED)) { assert.match(k, /^[0-9a-f]{64}$/); assert.ok(v.lines.length && !v.lines.some((l) => /[<>]/.test(l))); }
ok("옮긴 글 형식");
console.log(`${n}개 통과`);
