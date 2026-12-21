import { writeFileSync } from "node:fs";
import { join } from "node:path";

const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const names = ["", "Social media", "Application", "Mobile and tablet"];
export function writeGallery(root, items, selection, descriptions) {
  const cards = items
    .map((item) => {
      const group = item.folder === "APPLICATION" ? 2 : 3;
      const name = escape(item.id.replaceAll("_", " "));
      const groups = [group];
      if (selection.includes(item.id)) groups.push(1);
      if (
        item.id.includes("Roo") ||
        ["Friends_Match", "Opponent_Search"].includes(item.id)
      )
        groups.push(4);
      return `<article data-groups="${groups.join(" ")}">
 <a href="${escape(item.path)}"><img src="${escape(item.path)}" loading="lazy" decoding="async" alt="">
 <b>${name}</b></a>
 <span>${names[group]} · ${item.w} × ${item.h}</span>
 <p>${escape(descriptions[item.id])}</p></article>`;
    })
    .join("\n");
  const choices = [...names, "Roo & matches"]
    .map(
      (name, i) =>
        `<option value="${i}">${escape(name || "All captures")}</option>`,
    )
    .join("");
  writeFileSync(
    join(root, "index.html"),
    `<!doctype html><html lang="en"><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>ChatVerse · Screenshot gallery</title>
 <style>
 *{box-sizing:border-box}
 body{margin:0;background:#f5f6fc;color:#1e2042;font:16px/1.55 system-ui,sans-serif}
 main{width:min(92%,1400px);margin:0 auto;padding:clamp(22px,4vw,64px) 0}
 header{color:#5740b0;font-weight:800;letter-spacing:.09em}
 h1{font-size:clamp(2rem,5vw,3.8rem);line-height:1.16;margin:14px 0;letter-spacing:-.045em}
 p{color:#535875;margin:6px 0;max-width:77ch}
 nav,footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:24px 0}
 input,button,select,footer a{max-width:100%;min-height:46px;padding:10px 16px;border:1px solid #8587a0;border-radius:12px;background:white;color:inherit;font:inherit}
 input{flex:1;min-width:min(100%,220px)}
 select,button{cursor:pointer}
 output{font-variant-numeric:tabular-nums;min-width:104px;text-align:center}
 section{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:22px}
 article{padding:12px 12px 20px;background:white;border-radius:20px;box-shadow:0 5px 18px #2a26600c;border:1px solid #dedfee}
 article img{display:block;width:100%;aspect-ratio:16/10;object-fit:contain;background:#ebeef8;border-radius:12px}
 article a{display:block;text-decoration:none;color:#262753;font-weight:650;border-radius:14px}
 a:hover,button:hover{color:#5832c3;text-decoration:underline}
 :focus-visible{outline:3px solid #653cf4;outline-offset:3px}
 article b,article p,article span{display:block;margin-inline:8px}
 article b{font-size:1.18rem;margin-top:14px}
 span{font-size:.9rem;color:#6251a6}
 dialog{padding:16px;border:0;border-radius:18px;color:inherit;max-width:96vw;width:fit-content;max-height:96dvh}
 dialog::backdrop{background:#0b092cde}
 dialog img{display:block;width:100%;max-height:67dvh;object-fit:contain;background:#eef0f7}
 dialog strong{display:block;margin:8px 0;font-size:1.12rem}
 footer{margin:12px 0 0;gap:6px}
 footer a,button{font-size:15px;padding:9px 12px}
 body:has(dialog[open]){overflow:hidden}
 </style>
 <main><header>CHATVERSE</header><h1>Chat, play and explore</h1>
 <p>Explore real sessions on the local build. The accounts and conversations are fictional. Voice uses synthetic microphones. Phone and tablet views use Chrome emulation.</p>
 <p><a href="PORTFOLIO/ChatVerse-Portfolio-Cover.png">Portfolio cover</a> · <a href="SOCIAL_MEDIA/">Ordered social images</a></p>
 <nav aria-label="Filter screenshots"><select id="group" aria-label="Category">${choices}</select>
 <input type="search" id="search" placeholder="Search screenshots" aria-label="Search screenshots">
 <output aria-live="polite" id="count">${items.length} captures</output></nav>
 <section aria-label="Captures">${cards}</section></main>
 <dialog aria-labelledby="title"><img id="preview" alt=""><strong id="title" aria-live="polite"></strong>
 <footer><button id="back">Previous</button><button id="forward">Next</button><a id="full" target="_blank" rel="noopener">Original PNG</a><button id="close" autofocus>Close</button></footer></dialog>
 <script>
 const get=id=>document.getElementById(id), dialog=document.querySelector("dialog");
 const cards=Array.from(document.querySelectorAll("article"));
 let visible=cards, cursor=0;
 function filter(){
 const q=get("search").value.trim().toLowerCase(), category=get("group").value;
 visible=cards.filter(card=>{
 card.hidden=!(category==="0"||card.dataset.groups.split(" ").includes(category))||!card.textContent.toLowerCase().includes(q);
 return !card.hidden;
 });
 get("count").textContent=visible.length===0?"No matches":visible.length+" of "+cards.length;
 }
 function show(n){
 cursor=(n+visible.length)%visible.length;
 const card=visible[cursor], url=card.querySelector("a").href;
 get("preview").src=url;
 get("full").href=url;
 get("preview").alt=card.querySelector("p").textContent;
 get("title").textContent=card.querySelector("b").textContent+" · "+(cursor+1)+" / "+visible.length;
 if(!dialog.open)dialog.showModal();
 }
 for(const card of cards)card.querySelector("a").onclick=e=>{
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 e.preventDefault();show(visible.indexOf(card));
 };
 get("search").oninput=get("group").onchange=filter;
 get("back").onclick=()=>show(cursor-1);
 get("forward").onclick=()=>show(cursor+1);
 get("close").onclick=()=>dialog.close();
 dialog.onkeydown=e=>{
 if(e.key==="ArrowRight")show(cursor+1);
 if(e.key==="ArrowLeft")show(cursor-1);
 };
 filter();
 </script></html>`,
  );
}
