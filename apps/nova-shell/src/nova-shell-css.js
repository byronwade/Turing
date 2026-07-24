// The Nova shell stylesheet.
//
// This used to live inside turing-nova-design-source.jsx, which made that file
// carry ~1,600 lines of CSS on top of the component tree — and every stylesheet
// tweak re-hashed the design source, forcing a provenance reconcile across the
// manifest, the tokens file and the README. Splitting it lets the manifest
// govern the design surface and lets styling change on its own.
//
// Exported as a string (not a .css file) because the shell injects one <style>
// tag rather than shipping a stylesheet link: it is a local bundle with no
// network fetch, and one tag keeps per-render style objects at zero.

export const NOVA_SHELL_CSS = `
:root{
  --ink:#0a0a0a; --c1:#101012; --c2:#141416; --c3:#1b1b1e; --c4:#212125;
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.14);
  --tx:#ededed; --tx2:#9a9a9f; --tx3:#616166;
  --ac:#2e8dff; --ac-soft:rgba(46,141,255,.14); --ac-line:rgba(46,141,255,.4);
  --good:#34d399; --bad:#f87171; --warn:#fbbf24;
  --r:10px; --r-sm:7px; --r-lg:14px;
  /* motion: three intents, one scale — everything below composes from these */
  --ease-out:cubic-bezier(.2,.8,.2,1);      /* settle: things arriving or resizing */
  --ease-inout:cubic-bezier(.4,0,.2,1);     /* travel: things moving across the screen */
  --ease-spring:cubic-bezier(.3,1.3,.5,1);  /* overshoot: things that should feel physical */
  --dur-1:.08s;   /* press feedback */
  --dur-2:.12s;   /* standard UI transition */
  --dur-3:.18s;   /* panels and larger surfaces */
  --dur-4:.4s;    /* entrances */
  --mono:"Geist Mono",ui-monospace,"SF Mono",Menlo,monospace;
  --sans:"Geist","Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
}
*{box-sizing:border-box;margin:0;padding:0}
.nova,.nova *{font-family:var(--sans)}
.stage{
  position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden;
  background:transparent;font-family:var(--sans);
}
.nova{
  width:100%;height:100%;min-height:100vh;position:relative;
  background:var(--ink);color:var(--tx);display:flex;flex-direction:column;overflow:hidden;
  font-size:13px;line-height:1.45;letter-spacing:0;
  -webkit-font-smoothing:antialiased;user-select:none;
}
.nova.windowed{
  border-radius:14px;
  box-shadow:0 24px 70px -24px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.09);
}
.nova.maximized{border-radius:0;box-shadow:none}
button{font:inherit;line-height:1;color:inherit;background:none;border:none;cursor:pointer}
.nova svg{display:block;flex:none;transform-box:fill-box;transform-origin:center}
.nova button svg,.nova [role="button"] svg{margin:auto}
.nova :where(.window-control,.ib,.newtab,.lockb,.xc,.aud,.tst,.avatar,.shbadge,.apqbadge,.sm-ci,.glyph){position:relative;align-items:center;justify-items:center;justify-content:center;text-align:center}
.nova :where(.window-control,.ib,.newtab,.lockb,.xc,.aud,.tst,.avatar,.shbadge,.apqbadge,.sm-ci,.glyph)>svg{position:absolute;left:50%;top:50%;margin:0;transform:translate(-50%,-50%);pointer-events:none}
/* ---- light theme ---- */
.nova.light{
  --ink:#fbfbfc; --c1:#ffffff; --c2:#f7f8f9; --c3:#eef0f2; --c4:#e2e5e8;
  --line:#e9ebee; --line2:#d9dde2;
  --tx:#17181a; --tx2:#4b5057; --tx3:#8f959d;
  --ac-soft:rgba(46,141,255,.11); --ac-line:rgba(46,141,255,.38);
  --good:#0f9955; --bad:#dc3535; --warn:#c07c1d;
  box-shadow:0 30px 90px -18px rgba(30,30,60,.28),0 0 0 1px rgba(0,0,0,.09);
}
.nova.light.maximized{box-shadow:none}
.nova.light ::-webkit-scrollbar-thumb:hover{background:#b9b9c2}
.nova.light .bar.float{box-shadow:0 12px 32px -12px rgba(30,30,60,.28)}
.nova.light .pop,.nova.light .toast,.nova.light .banner,.nova.light .findbar,.nova.light .modal{box-shadow:0 18px 48px -14px rgba(30,30,60,.3)}
/* light DevTools accents that need more contrast */
.nova.light .el-v{color:#15803d}
.nova.light .el-a{color:#7c3aed}
.nova.light .con-row.warn .con-m{color:#b45309}
.nova.light .con-row.error .con-m{color:#dc2626}
.nova.light .fps i{opacity:.75}
.mono{font-family:var(--mono);letter-spacing:0}
::selection{background:var(--ac-soft)}

/* ---- single bar: window controls, nav, tabs-as-text, actions ---- */
.bar{display:flex;align-items:center;gap:6px;height:44px;padding:0 10px 0 12px;background:var(--c2);border-bottom:1px solid var(--line);-webkit-app-region:no-drag;position:relative;overflow:hidden}
.bar-main{display:flex;align-items:center;gap:6px;min-width:0;flex:1;height:100%;overflow:hidden;-webkit-app-region:no-drag}
.drag-strip{position:absolute;left:0;right:0;top:0;height:12px;z-index:4;-webkit-app-region:drag}
.bar.windows .drag-strip{right:118px}
.bar.macos .drag-strip{left:74px}
.drag-rail{align-self:stretch;flex:0 0 24px;min-width:24px;-webkit-app-region:drag;position:relative}
.drag-rail::after{content:"";position:absolute;left:11px;top:10px;bottom:10px;width:1px;background:var(--line)}
.bar.windows .drag-rail{order:2;margin-left:4px;margin-right:2px}
.bar.macos .drag-rail{order:1;margin-right:2px}
.bar.windows .bar-main{order:1}
.bar.windows .window-controls.windows{order:3;margin-left:2px;margin-right:0}
.bar.macos .bar-main{order:2}
.bar.float{position:absolute;top:0;left:0;right:0;z-index:66;animation:barin var(--dur-3) var(--ease-out) both;box-shadow:0 12px 32px -12px color-mix(in srgb,var(--tx) 37%,transparent)}
@keyframes barin{from{transform:translateY(-100%)}to{transform:none}}
.peek{position:absolute;top:0;left:0;right:0;height:16px;z-index:65}
.lsweep{position:absolute;left:0;bottom:-1px;height:2px;width:26%;border-radius:2px;pointer-events:none;
  background:linear-gradient(90deg,transparent,var(--ac),transparent);animation:lsweep .9s var(--ease-inout) forwards}
@keyframes lsweep{from{transform:translateX(-110%)}to{transform:translateX(500%)}}
.ttab.s1{opacity:.72}
.ttab.s2{opacity:.42}
.ttab.s1:hover,.ttab.s2:hover{opacity:1}
.ttab.pinned{min-width:auto;max-width:120px;background:var(--c1)}
.ttab.pinned.on{min-width:150px;background:var(--c3)}
.ttab:active{cursor:grabbing}
.window-controls{display:flex;align-items:center;justify-content:flex-start;flex:none;height:28px;-webkit-app-region:no-drag}
.window-control{position:relative;display:grid;place-items:center;place-content:center;flex:none;color:var(--tx2);line-height:0;transition:background var(--dur-2),color var(--dur-2),opacity var(--dur-2)}
.window-control > svg,.window-control > span{position:absolute;left:50%;top:50%;margin:0;transform:translate(-50%,-50%)}
.window-controls.macos{gap:8px;width:60px}
.window-controls.macos .window-control{width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 .5px rgba(0,0,0,.18)}
.window-controls.macos .window-control span{width:5px;height:5px;display:block;opacity:0;transition:opacity var(--dur-2)}
.window-controls.macos:hover .window-control span{opacity:.65}
.mac-close{background:#ff5f57}.mac-min{background:#febc2e}.mac-max{background:#28c840}
.mac-close span{background:linear-gradient(45deg,transparent 40%,#5b1515 40% 60%,transparent 60%),linear-gradient(-45deg,transparent 40%,#5b1515 40% 60%,transparent 60%)}
.mac-min span{height:1.5px;background:#6f4a00}
.mac-max span{background:linear-gradient(135deg,#0b5f20 0 48%,transparent 50%)}
.window-controls.windows{align-self:center;width:92px;margin-left:0;margin-right:0;gap:0;justify-content:flex-end}
.window-controls.windows .window-control{width:28px;height:28px;border-radius:var(--r);color:var(--tx2)}
.window-controls.windows .window-control:hover{background:var(--c3);color:var(--tx)}
.window-controls.windows .win-close:hover{background:#dc3535;color:white}
.window-controls.windows svg{display:block;margin:auto}
.nav{display:flex;align-items:center;gap:0;flex:none;opacity:.58;transition:opacity var(--dur-3)}
.bar:hover .nav{opacity:1}
.numhint{font-family:var(--mono);font-size:9px;color:var(--tx2);border:1px solid var(--line2);border-radius:4px;padding:0 4px;flex:none;animation:fade var(--dur-3) both}
.ttab .rn{background:none;border:none;outline:none;color:var(--tx);font-size:12.5px;width:120px;font-family:var(--sans)}
.ttab.peeking{box-shadow:inset 0 0 0 1px var(--ac-line)}
.ttabs{position:relative;flex:1 1 auto;align-self:stretch;display:flex;align-items:center;gap:2px;min-width:0;overflow:hidden;scrollbar-width:none;-webkit-app-region:drag}
.ttabs::-webkit-scrollbar{display:none}
.ttab:hover{background:var(--c3);color:var(--tx2)}
.ttab:hover .xc{opacity:.6}
.ttab .xc:hover{background:var(--c4);opacity:1}
.site{flex:1;display:flex;align-items:center;justify-content:center;gap:8px;height:30px;min-width:0;border-radius:var(--r);color:var(--tx2);font-family:var(--mono);font-size:12px;line-height:1;transition:background var(--dur-2)}
.site:hover{background:var(--c3)}
.site .kbd{font-size:9px;color:var(--tx3);border:1px solid var(--line);border-radius:4px;padding:1px 4px}
.addrbar{display:flex;align-items:center;gap:8px;padding:5px 12px 7px;flex:none;-webkit-app-region:no-drag}
.addrbar .site{flex:1;height:34px;justify-content:flex-start;padding:0 12px;border:1px solid var(--line);border-radius:9px;background:var(--c1);font-size:12.5px}
.addrbar .site:hover{background:var(--c2);border-color:var(--line2)}
.addrbar .site .ttl{flex:1;text-align:left}
.addrbar .site .kbd{margin-left:auto}
.site-lock{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;border-radius:4px;padding:2px;margin:-2px}
.site-lock:hover{background:var(--c3)}
.lockb{width:26px;height:26px;border-radius:var(--r);display:grid;place-items:center;color:var(--good);flex:none;transition:background var(--dur-2)}
.lockb:hover{background:var(--c3)}
.acts{display:flex;align-items:center;justify-content:flex-end;gap:2px;flex:none;margin-left:auto;min-width:0;height:30px;-webkit-app-region:no-drag}
.newtab{width:28px;height:28px;border-radius:var(--r);display:grid;place-items:center;place-content:center;color:var(--tx3);line-height:0;flex:none;transition:background var(--dur-2),color var(--dur-2)}
.newtab:hover{background:var(--c3);color:var(--tx)}
.mid{flex:1;display:flex;min-height:0}
.main{flex:1;display:flex;flex-direction:column;min-width:0}
.bar.bottom{border-bottom:none;border-top:1px solid var(--line);height:42px}
.vwrap{width:224px;flex:none;overflow:hidden;transition:width .24s var(--ease-out);display:flex}
.vwrap.closed{width:0}
.vwrap.right{justify-content:flex-end}
.siderail{position:absolute;left:0;top:50%;transform:translateY(-50%);z-index:40;width:22px;height:64px;border-radius:0 var(--r) var(--r) 0;background:var(--c2);border:1px solid var(--line);border-left:none;display:grid;place-items:center;color:var(--tx3);opacity:.55;transition:opacity var(--dur-3),color var(--dur-3)}
.siderail:hover{opacity:1;color:var(--tx)}
.siderail.right{left:auto;right:0;border-radius:var(--r) 0 0 var(--r);border:1px solid var(--line);border-right:none}
.vtabs{width:224px;flex:none;background:var(--c2);border-right:1px solid var(--line);display:flex;flex-direction:column;gap:2px;padding:8px;overflow-y:auto}
.vnew-top{display:flex;align-items:center;gap:8px;height:30px;padding:0 9px;margin-bottom:6px;border-radius:var(--r);border:1px dashed var(--line2);font-size:12px;color:var(--tx3);width:100%;text-align:left;transition:color var(--dur-2),border-color var(--dur-2),background var(--dur-2)}
.vnew-top:hover{color:var(--tx);border-color:var(--line2);border-style:solid;background:var(--c3)}
.vnew-top .kbd{opacity:.7}
.vzone{display:flex;flex-direction:column;gap:1px}
.vsep{height:1px;background:var(--line);margin:8px 4px}
.vsec{display:flex;flex-direction:column;gap:1px;margin:2px 0}
.vsec-h{display:flex;align-items:center;gap:7px;height:24px;padding:0 7px;border-radius:var(--r-sm);font-size:11px;font-weight:550;color:var(--tx2);background:transparent;border:none;width:100%;text-align:left;transition:background var(--dur-2)}
.vsec-h:hover{background:var(--c3)}
.vsec-h svg{color:var(--tx3)}
.vsec-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vsec-c{margin-left:auto;font-size:9.5px;color:var(--tx3)}
.vsec-w{display:grid;grid-template-rows:1fr;transition:grid-template-rows .24s var(--ease-out)}
.vsec-w.closed{grid-template-rows:0fr}
.vsec-w>.vsec-b{overflow:hidden;min-height:0}
.vsec-b{display:flex;flex-direction:column;gap:1px;padding-left:9px}
.vtabs.right{border-right:none;border-left:1px solid var(--line)}
.vtab:hover{background:var(--c3);color:var(--tx2)}
.vtab .ttl{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vtab:hover .xc{opacity:.6}
.vtab .xc:hover{background:var(--c4);opacity:1}
.vnew{display:flex;align-items:center;gap:8px;height:30px;padding:0 10px;border-radius:var(--r);color:var(--tx3);font-size:12.5px;margin-top:2px;transition:background var(--dur-2),color var(--dur-2)}
.vnew:hover{background:var(--c3);color:var(--tx)}

/* ===== mock web pages — designed sites, light-first, per-domain brand ===== */
.wp{min-height:100%;display:flex;flex-direction:column;background:#fff;color:#191a1f;position:relative;font-family:var(--sans)}
.wp,.wp *{letter-spacing:-.005em}
.sm-nav{display:flex;align-items:center;gap:26px;height:58px;padding:0 36px;border-bottom:1px solid #ececf0;flex:none;background:#fff;position:sticky;top:0;z-index:3}
.sm-mark{display:flex;align-items:center;gap:9px;font-weight:650;font-size:14.5px;color:#141419}
.sm-dot{width:20px;height:20px;border-radius:7px;background:var(--bc,#111);display:grid;place-items:center;color:#fff;font-size:10px;font-weight:700}
.sm-link{font-size:13px;color:#5a5e6a;cursor:pointer}
.sm-link:hover{color:#141419}
.sm-cta{margin-left:auto;height:32px;padding:0 14px;border-radius:7px;background:var(--bc,#111);color:#fff;font-size:12.5px;font-weight:550;display:inline-flex;align-items:center;gap:7px}
.sm-ghost{height:32px;padding:0 13px;border-radius:7px;border:1px solid #e3e4ea;color:#33343c;font-size:12.5px;font-weight:500;display:inline-flex;align-items:center}
.sm-wrap{width:100%;max-width:1020px;margin:0 auto;padding:0 36px}
.sm-hero{padding:74px 0 44px;text-align:center}
.sm-kick{display:inline-flex;align-items:center;gap:7px;font-size:11.5px;font-weight:550;color:var(--bc,#111);background:color-mix(in srgb,var(--bc,#111) 8%,#fff);border:1px solid color-mix(in srgb,var(--bc,#111) 18%,#fff);border-radius:999px;padding:5px 12px;margin-bottom:20px}
.sm-h1{font-size:44px;line-height:1.08;font-weight:700;letter-spacing:-.03em;color:#121318;max-width:640px;margin:0 auto 16px}
.sm-sub{font-size:16px;line-height:1.6;color:#5c6070;max-width:520px;margin:0 auto 26px}
.sm-art{height:300px;border-radius:14px;margin:8px 0 30px;position:relative;overflow:hidden;background:linear-gradient(135deg,color-mix(in srgb,var(--bc,#111) 12%,#fff),color-mix(in srgb,var(--bc,#111) 4%,#f7f8fb) 55%,#fff);border:1px solid #e8e9ef;box-shadow:inset 0 1px 0 #fff}
.sm-art i{position:absolute;border-radius:10px;background:#fff;border:1px solid #e6e7ee;box-shadow:0 18px 40px -18px rgba(20,22,40,.25)}
.sm-logos{display:flex;align-items:center;justify-content:center;gap:34px;padding:6px 0 46px;color:#a2a6b3;font-size:13px;font-weight:600;letter-spacing:.02em}
.sm-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding-bottom:52px}
.sm-card{border:1px solid #e9eaf0;border-radius:14px;padding:20px;background:#fff;box-shadow:0 1px 2px rgba(20,22,40,.04)}
.sm-ci{width:34px;height:34px;border-radius:7px;background:color-mix(in srgb,var(--bc,#111) 9%,#fff);color:var(--bc,#111);display:grid;place-items:center;margin-bottom:13px}
.sm-ct{font-size:14.5px;font-weight:600;margin-bottom:6px;color:#16171c}
.sm-cd{font-size:12.8px;line-height:1.6;color:#666b78}
.sm-article{max-width:640px;margin:0 auto;padding:8px 0 60px}
.sm-foot{border-top:1px solid #ececf0;padding:26px 0 40px;display:flex;gap:40px;font-size:12px;color:#8a8e9b}
.sm-foot b{display:block;color:#3a3d47;font-weight:600;margin-bottom:8px;font-size:12px}
.sm-foot span{display:block;padding:3px 0;cursor:pointer}
/* app shell (linear/mercury/github/stripe) */
.ap-shell{flex:1;display:flex;min-height:0}
.ap-side{width:222px;flex:none;border-right:1px solid #ececf0;background:#fafafc;padding:14px 10px;font-size:12.8px}
.ap-sec{font-size:10.5px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:#9a9eab;padding:14px 10px 6px}
.ap-item{display:flex;align-items:center;gap:9px;height:30px;padding:0 10px;border-radius:7px;color:#4c505c;cursor:pointer}
.ap-item:hover{background:#f0f1f5}
.ap-item.on{background:#ebedf3;color:#17181d;font-weight:550}
.ap-item .n{margin-left:auto;font-size:10.5px;color:#9a9eab;font-family:var(--mono)}
.ap-main{flex:1;min-width:0;display:flex;flex-direction:column}
.ap-head{display:flex;align-items:center;gap:12px;height:52px;padding:0 24px;border-bottom:1px solid #ececf0;flex:none}
.ap-title{font-size:14.5px;font-weight:650;color:#16171c}
.ap-chip{font-size:11px;color:#6a6e7b;border:1px solid #e6e7ee;border-radius:7px;padding:3px 9px;background:#fff;cursor:pointer}
.ap-chip.on{background:#f0f1f6;color:#22232a;border-color:#dcdee8}
/* rows */
.iss-row{display:flex;align-items:center;gap:12px;height:44px;padding:0 24px;border-bottom:1px solid #f1f2f6;font-size:13px;cursor:default}
.iss-row:hover{background:#fafbfd}
.iss-pri{width:14px;text-align:center;font-size:11px;flex:none}
.iss-id{font-family:var(--mono);font-size:11px;color:#8b8fa0;width:62px;flex:none}
.iss-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#1c1d24}
.lb{font-size:10px;font-weight:600;border-radius:7px;padding:2px 7px;flex:none}
.stdot{width:9px;height:9px;border-radius:50%;flex:none;border:2px solid transparent}
.ava{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:8.5px;font-weight:700;color:#fff;flex:none}
.iss-tm{font-size:11px;color:#a0a4b1;width:26px;text-align:right;flex:none;font-family:var(--mono)}
/* mercury */
.me-hero{padding:30px 0 6px}
.me-lbl{font-size:12px;color:#7a7e8b;margin-bottom:6px}
.me-bal{font-size:40px;font-weight:650;letter-spacing:-.02em;font-family:var(--mono);color:#141519;display:flex;align-items:baseline;gap:14px}
.me-up{font-size:13px;color:#0f9955;font-weight:600;font-family:var(--sans)}
.me-cards{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;padding:20px 0}
.me-card{border:1px solid #e9eaf0;border-radius:14px;padding:16px 18px;background:#fff}
.me-cn{font-size:12px;color:#7a7e8b;display:flex;align-items:center;gap:8px}
.me-cv{font-size:20px;font-weight:650;font-family:var(--mono);margin-top:8px;color:#16171c}
.me-apy{font-size:10px;font-weight:650;color:#0f9955;background:#e9f8f0;border-radius:7px;padding:2px 7px;margin-left:auto}
.tx-row{display:flex;align-items:center;gap:14px;height:46px;padding:0 18px;border-bottom:1px solid #f1f2f6;font-size:13px}
.tx-row:hover{background:#fafbfd}
.tx-ic{width:30px;height:30px;border-radius:7px;display:grid;place-items:center;font-size:11px;font-weight:700;color:#fff;flex:none}
.tx-n{flex:1;min-width:0;color:#1c1d24}
.tx-c{font-size:10.5px;color:#8b8fa0;border:1px solid #ececf2;border-radius:7px;padding:2px 8px;flex:none}
.tx-d{font-size:11px;color:#a0a4b1;width:52px;flex:none;font-family:var(--mono)}
.tx-a{font-family:var(--mono);font-size:12.5px;width:96px;text-align:right;flex:none;color:#1c1d24}
.tx-a.pos{color:#0f9955}
/* github */
.gh-head{padding:22px 0 0}
.gh-name{display:flex;align-items:center;gap:9px;font-size:18px;font-weight:600}
.gh-name .mono{color:#0969da}
.gh-pub{font-size:10.5px;color:#6a6e7b;border:1px solid #d9dbe3;border-radius:999px;padding:2px 8px;font-weight:500}
.gh-stats{display:flex;gap:8px;padding:14px 0}
.gh-file{display:flex;align-items:center;gap:12px;height:38px;padding:0 16px;border-bottom:1px solid #eef0f4;font-size:12.8px}
.gh-file:hover{background:#f6f8fa}
.gh-file .f{width:170px;flex:none;color:#0969da;display:flex;align-items:center;gap:9px}
.gh-file .m{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#59606d}
.gh-file .t{font-size:11px;color:#8b909c;flex:none}
.gh-md{border:1px solid #e6e8ee;border-radius:10px;margin:18px 0 40px;overflow:hidden}
.gh-md-h{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid #eef0f4;font-size:12px;color:#59606d;background:#f8f9fb}
.gh-md-b{padding:22px 26px;font-size:13.5px;line-height:1.7;color:#2a2c34}
.gh-md-b h1{font-size:22px;margin:0 0 10px;font-weight:650}
.gh-code{background:#f6f8fa;border:1px solid #e8eaef;border-radius:7px;padding:12px 14px;font-family:var(--mono);font-size:11.5px;color:#24292f;margin-top:14px;line-height:1.7}
/* stripe */
.st-tbl{border:1px solid #e9eaf0;border-radius:10px;overflow:hidden;margin:18px 0 40px;background:#fff}
.st-hd,.st-r{display:grid;grid-template-columns:110px 1.5fr 110px 96px 90px;gap:12px;align-items:center;padding:0 18px}
.st-hd{height:38px;font-size:10.5px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:#8b8fa0;border-bottom:1px solid #eef0f4;background:#fafbfd}
.st-r{height:44px;font-size:12.8px;border-bottom:1px solid #f1f2f6}
.st-r:hover{background:#fafbfd}
.st-b{font-size:10.5px;font-weight:650;border-radius:7px;padding:3px 8px;width:fit-content}
/* video grid */
.yt-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px 14px;padding:24px 0 48px}
.yt-th{position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden}
.yt-dur{position:absolute;right:7px;bottom:7px;background:rgba(10,10,14,.85);color:#fff;font-size:10px;font-family:var(--mono);border-radius:4px;padding:2px 6px}
.yt-t{font-size:13px;font-weight:550;color:#17181d;margin:9px 0 3px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.yt-m{font-size:11.5px;color:#7a7e8b}
/* search results */
.se-r{padding:14px 0;max-width:600px}
.se-u{font-size:12px;color:#1a6b2f;display:flex;align-items:center;gap:7px}
.se-t{font-size:17px;color:#1a0dab;padding:3px 0 4px;cursor:pointer}
.se-t:hover{text-decoration:underline}
.se-d{font-size:12.8px;color:#4d5156;line-height:1.55}
/* prose */
.sm-pq{border-left:3px solid var(--bc,#111);padding:6px 0 6px 18px;margin:26px 0;font-size:17px;line-height:1.6;color:#1e2027;font-weight:500}
/* reader */
.rd h1{font-size:30px;line-height:1.2;font-weight:700;letter-spacing:-.02em;margin:0 0 10px;color:#1c1a15}
.rd .by{font-size:12.5px;color:#8b8678;margin-bottom:30px}
.rd p{font-size:15.5px;line-height:1.85;margin:0 0 20px;color:#33302a}
/* live snapshots — real pixels of the real web */
.shot-img{width:100%;display:block;background:#fff;min-height:200px;transition:opacity .3s;mask-image:linear-gradient(180deg,#000 calc(100% - 56px),transparent);-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - 56px),transparent)}
.shot-load{position:absolute;top:0;left:0;right:0;min-height:720px;background:#fff;z-index:1}
.sk-nav{height:58px;border-bottom:1px solid #eef0f4;display:flex;align-items:center;gap:18px;padding:0 36px}
.sk-b{border-radius:7px;background:linear-gradient(90deg,#f2f3f7 25%,#e8eaf0 37%,#f2f3f7 63%);background-size:400% 100%;animation:shm 1.3s ease infinite}
@keyframes shm{0%{background-position:100% 0}100%{background-position:-100% 0}}
.sk-cap{position:absolute;top:14px;right:16px;font-size:9.5px;color:#b6bac4;letter-spacing:.05em}
/* live pages */
.live-wrap{flex:1;position:relative;min-height:0;background:#fff}
.live-fr{position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff}
.live-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;font-size:12.5px;color:#8b8fa0;background:#fff;z-index:1}
.live-tag{position:absolute;top:10px;right:14px;z-index:2;font-size:9px;font-weight:700;letter-spacing:.1em;color:#fff;background:var(--bc,#e5484d);border-radius:7px;padding:3px 8px;box-shadow:0 6px 16px -6px rgba(0,0,0,.3);pointer-events:none}
.live-error{position:absolute;inset:0;z-index:3;display:grid;place-items:center;background:#fff;color:#1d1f25;padding:34px}
.live-error .box{width:min(560px,100%);border:1px solid #e5e7ee;border-radius:10px;background:#fafbfc;padding:22px;box-shadow:0 18px 48px -30px rgba(20,24,40,.28)}
.live-error .t{font-size:15px;font-weight:650;margin-bottom:7px;color:#181a20}
.live-error .d{font-size:12.5px;color:#626977;line-height:1.55;margin-bottom:14px}
.live-error .meta{display:grid;grid-template-columns:92px 1fr;gap:7px 12px;font-size:11.5px;color:#687082}
.live-error .meta b{font-family:var(--mono);font-weight:500;color:#252833;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.live-error button{margin-top:16px;height:30px;padding:0 11px;border-radius:7px;background:#1d4ed8;color:white;font-size:12px;font-weight:600}
/* boost tint rides the brand var */
.wp.boost{--bc:var(--boost)}
/* split view */
.splitwrap{display:flex;height:100%;min-height:0}
.pane{flex:1;min-width:0;position:relative;display:flex;flex-direction:column;overflow:hidden}
.pane.dropover{box-shadow:inset 0 0 0 2px var(--ac);z-index:2}
.pane.dropover::after{content:"Drop tab here";position:absolute;left:0;right:0;top:32px;bottom:0;display:grid;place-items:center;font-size:12px;font-weight:600;letter-spacing:-.01em;color:var(--ac);background:var(--ac-soft);pointer-events:none;z-index:5}
.splitwrap.dragging .pane-body{pointer-events:none}
.pane-h{display:flex;align-items:center;justify-content:space-between;height:32px;padding:0 6px 0 12px;border-bottom:1px solid var(--line);background:var(--c2);font-size:11px;color:var(--tx2);flex:none}
.pane-body{flex:1;position:relative;min-height:0}
.pane-dom{display:flex;align-items:center;gap:7px;min-width:0}
.pane-h .mono{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pane-divider{flex:none;width:9px;margin:0 -4px;position:relative;z-index:6;cursor:col-resize;display:flex;align-items:center;justify-content:center}
.pane-divider::before{content:"";position:absolute;top:0;bottom:0;left:4px;width:1px;background:var(--line2);transition:background var(--dur-2)}
.pane-divider::after{content:"";width:3px;height:36px;border-radius:2px;background:var(--line2);opacity:0;transition:opacity var(--dur-2),background var(--dur-2)}
.pane-divider:hover::before,.pane-divider.drag::before{background:var(--ac-line)}
.pane-divider:hover::after,.pane-divider.drag::after{opacity:1;background:var(--tx3)}
.col-resizing,.col-resizing *{cursor:col-resize!important;user-select:none!important}
/* find in page */
/* confirm modal */
.modalveil{position:absolute;inset:0;z-index:85;background:rgba(5,5,7,.5);backdrop-filter:blur(8px);display:grid;place-items:center;animation:fade var(--dur-2) both}
.modal{width:340px;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);padding:22px;box-shadow:0 32px 90px -20px color-mix(in srgb,var(--tx) 43%,transparent);animation:pop var(--dur-3) both}
.modal .mt{font-size:15px;font-weight:600;letter-spacing:-.01em;margin-bottom:7px}
.modal .md{font-size:12.5px;color:var(--tx3);line-height:1.55;margin-bottom:18px}
.modal .mrow{display:flex;gap:8px;justify-content:flex-end}
/* restore banner */
.banner{position:absolute;top:16px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r);padding:8px 14px;font-size:12px;color:var(--tx2);box-shadow:0 16px 40px -12px color-mix(in srgb,var(--tx) 31%,transparent);animation:pop var(--dur-3) var(--dur-2) both;white-space:nowrap;z-index:5}
.banner .dm{color:var(--tx3);font-size:12px;padding:2px 6px;border-radius:var(--r-sm)}
.banner .dm:hover{background:var(--c3);color:var(--tx)}
/* audio chip glyph */
.aud{width:16px;height:16px;margin:-2px;border-radius:var(--r-sm);display:grid;place-items:center;place-content:center;line-height:0;color:var(--tx3);flex:none;position:relative}
.aud:hover{background:var(--c4);color:var(--tx)}
/* link preview */
.linkpill{position:sticky;bottom:10px;left:12px;display:inline-block;background:var(--c2);border:1px solid var(--line);border-radius:var(--r);padding:4px 9px;font-size:10.5px;color:var(--tx2);animation:fade var(--dur-2) both;z-index:4;margin:0 0 10px 12px}
.nova.light .linkpill{background:#fff;border-color:rgba(0,0,0,.1);color:#555}
/* reader */
.wp.reader{background:#0d0d10;color:#d8d6d1}
.nova.light .wp.reader{background:#fbfaf7;color:#26241f}
.rd{max-width:620px;margin:0 auto;width:100%;padding:64px 32px}
.rd-k{font-size:11px;color:var(--tx3);margin-bottom:22px;letter-spacing:.04em;text-transform:uppercase;font-family:var(--mono)}
.toast{position:absolute;top:14px;left:50%;transform:translateX(-50%);z-index:70;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r);padding:8px 14px;font-size:12px;color:var(--tx2);box-shadow:0 16px 40px -12px color-mix(in srgb,var(--tx) 30%,transparent);animation:pop var(--dur-3) var(--ease-out) both;pointer-events:none;white-space:nowrap;display:flex;align-items:center;gap:12px}
.toast.act{pointer-events:auto}
.toast .undo{color:var(--ac);font-size:12px;font-weight:500;padding:2px 6px;border-radius:var(--r-sm)}
.toast .undo:hover{background:var(--ac-soft)}
.wctl{display:flex;gap:2px;-webkit-app-region:no-drag}
.wbtn{width:30px;height:24px;display:grid;place-items:center;border-radius:var(--r-sm);color:var(--tx3);transition:background var(--dur-2),color var(--dur-2)}
.wbtn:hover{background:var(--c2);color:var(--tx)}

/* ---- shared icon button ---- */
.ib{width:30px;height:30px;min-width:30px;border-radius:var(--r);display:grid;place-items:center;place-content:center;color:var(--tx2);line-height:0;transition:background var(--dur-2),color var(--dur-2),transform .06s;-webkit-app-region:no-drag;flex:none}
.ib:hover{background:var(--c3);color:var(--tx)}
.ib:active{transform:scale(.94)}
.ib.off{color:var(--tx3);cursor:default}
.ib.off:hover{background:none;color:var(--tx3)}
.ib.on{background:var(--ac-soft);color:var(--ac)}

/* ---- bookmarks bar ---- */
.bkbar{display:flex;align-items:center;gap:2px;height:34px;padding:0 10px;background:var(--c2);border-bottom:1px solid var(--line);overflow:hidden}
.bk{display:flex;align-items:center;gap:7px;height:26px;padding:0 9px;border-radius:var(--r);color:var(--tx2);font-size:12px;white-space:nowrap;transition:background var(--dur-2),color var(--dur-2)}
.bk:hover{background:var(--c3);color:var(--tx)}
.bk .fav{width:14px;height:14px;border-radius:4px;display:grid;place-items:center;font-size:8px;font-weight:700;flex:none}

/* ---- viewport ---- */
.view{flex:1;overflow:hidden;position:relative;background:linear-gradient(180deg,rgba(255,255,255,.94),rgba(247,249,252,.96)),linear-gradient(90deg,transparent 0,rgba(10,20,45,.045) 35%,transparent 70%),var(--c1)}
.view::before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(#edf1f6 0 0) 40px 40px/min(520px,42vw) 22px no-repeat,linear-gradient(#f3f6fa 0 0) 40px 82px/min(760px,62vw) 12px no-repeat,linear-gradient(#f3f6fa 0 0) 40px 110px/min(680px,56vw) 12px no-repeat,linear-gradient(#eef2f7 0 0) 40px 168px/calc(100% - 80px) 1px no-repeat;opacity:.78}
.view-nt::before{display:none}
.nova:not(.light) .view{background:var(--ink)}
.nova:not(.light) .view::before{display:none}
.view>*{position:relative}
.scroll{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden}

/* ---- new tab ---- */
.nt{min-height:100%;display:flex;flex-direction:column;align-items:center;padding:0 24px}
.nt-hero::before{content:"";position:absolute;top:-140px;left:50%;transform:translateX(-50%);width:720px;height:420px;background:radial-gradient(closest-side,color-mix(in srgb,var(--ac) 9%,transparent),transparent 70%);pointer-events:none;filter:blur(2px)}
.nt-hero{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;max-width:640px;padding:80px 0 40px}
.glyph{width:30px;height:30px;border-radius:var(--r);background:var(--ac);display:grid;place-items:center}
.bigsearch{
  width:100%;display:flex;align-items:center;gap:12px;height:52px;padding:0 18px;
  background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);
  transition:border-color var(--dur-3),box-shadow var(--dur-3);cursor:text;
  animation:rise .6s .06s var(--ease-out) both;
}
.bigsearch:hover{border-color:var(--line2)}
.bigsearch.focus{border-color:var(--ac-line);box-shadow:0 0 0 4px var(--ac-soft)}
.bigsearch input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:15px}
.bigsearch input::placeholder{color:var(--tx3)}
.bigsearch .hint{font-size:11px;color:var(--tx3);border:1px solid var(--line);border-radius:var(--r-sm);padding:3px 7px;font-family:var(--mono)}
.ticker{
  display:flex;align-items:center;gap:8px;margin-top:20px;color:var(--tx3);font-size:12px;
  animation:rise .6s var(--dur-2) var(--ease-out) both;
}
.ticker b{font-family:var(--mono);color:var(--tx2);font-weight:500;font-variant-numeric:tabular-nums}
.quick{width:100%;max-width:640px;padding-bottom:64px;animation:rise .6s var(--dur-3) var(--ease-out) both}
.quick .lbl{font-size:11px;font-weight:600;color:var(--tx3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:14px;padding-left:2px}
.qgrid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}
.q{display:flex;flex-direction:column;align-items:center;gap:9px;padding:14px 6px;border-radius:var(--r-lg);border:1px solid transparent;transition:background var(--dur-2),border-color var(--dur-2),transform var(--dur-2)}
.q:hover{background:var(--c2);border-color:var(--line);transform:translateY(-2px)}
.q .fav{width:34px;height:34px;border-radius:var(--r);display:grid;place-items:center;font-size:14px;font-weight:600}
.q span{font-size:11px;color:var(--tx2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}

/* ---- generic page (settings/history/etc) ---- */
.pnav{width:230px;flex:none;border-right:1px solid var(--line);padding:22px 12px;position:sticky;top:0;height:100%;overflow-y:auto}
.pnav-search{display:flex;align-items:center;gap:8px;height:30px;padding:0 9px;margin:0 2px 10px;border:1px solid var(--line);border-radius:var(--r);background:var(--c1)}
.pnav-search input{flex:1;background:none;border:none;outline:none;font-size:12px;color:var(--tx);min-width:0}
.pnav-search input::placeholder{color:var(--tx3)}
.pnav-none{padding:14px 10px;font-size:11.5px;color:var(--tx3)}
.pnav h2{font-size:15px;font-weight:600;padding:0 10px 16px;display:flex;align-items:center;gap:9px}
.pnav .grp{font-size:10px;font-weight:600;color:var(--tx3);text-transform:uppercase;letter-spacing:.08em;padding:14px 10px 6px}
.pnav a{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;border-radius:var(--r);color:var(--tx2);font-size:13px;transition:background var(--dur-2),color var(--dur-2)}
.pnav a:hover{background:var(--c2);color:var(--tx)}
.pnav a.on{background:var(--c3);color:var(--tx);font-weight:500}
.pnav a.on svg{color:var(--ac)}
.pbody{flex:1;overflow-y:auto;padding:40px 40px 80px}

.psub{color:var(--tx2);font-size:13px;margin-bottom:30px}

.sect{margin-bottom:32px}
.sect-h{font-size:12.5px;font-weight:550;color:var(--tx3);margin-bottom:10px}
.card{background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden}
.row{display:flex;align-items:center;gap:14px;padding:14px 18px;border-bottom:1px solid var(--line)}
.row:last-child{border-bottom:none}
.row .ico{width:16px;display:grid;place-items:center;color:var(--tx3);flex:none}
.row .meta{flex:1;min-width:0}
.row .meta .t{font-size:13px;font-weight:500}
.row .meta .d{font-size:12px;color:var(--tx3);margin-top:2px;overflow-wrap:anywhere}
.row .val{color:var(--tx2);font-size:12px;font-family:var(--mono);text-align:right;max-width:220px;overflow-wrap:anywhere}
.tmet{display:flex;align-items:center;justify-content:flex-end;gap:5px;flex-wrap:wrap;margin-left:auto}
.tmet .mb{font-size:10px;color:var(--tx2);background:var(--c3);border:1px solid var(--line2);border-radius:6px;padding:2px 5px}

/* switch */
.sw{width:38px;height:22px;border-radius:var(--r-lg);background:var(--c4);position:relative;flex:none;transition:background var(--dur-3);cursor:pointer}
.sw::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform var(--dur-3) var(--ease-spring)}
.sw.on{background:var(--ac)}
.sw.on::after{transform:translateX(16px)}

/* segmented */
.seg{display:flex;background:var(--c1);border:1px solid var(--line);border-radius:var(--r);padding:2px}
.seg button{padding:5px 12px;border-radius:var(--r);color:var(--tx2);font-size:12px;font-weight:500;transition:background var(--dur-2),color var(--dur-2);display:flex;align-items:center;gap:6px}
.seg button.on{background:var(--c4);color:var(--tx)}

/* select pill */
.pill{display:flex;align-items:center;gap:7px;height:32px;padding:0 12px;background:var(--c1);border:1px solid var(--line);border-radius:var(--r);color:var(--tx);font-size:12px;transition:border-color var(--dur-2)}
.pill:hover{border-color:var(--line2)}

/* stats */

/* history */
.htop{display:flex;align-items:center;gap:12px;margin-bottom:22px}
.hsearch.focus{border-color:var(--ac-line);box-shadow:0 0 0 3px var(--ac-soft)}
.hsearch input::placeholder{color:var(--tx3)}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.hlist{position:relative;background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden}
.hwin{position:relative;height:520px;overflow-y:auto}
.hrow{display:flex;align-items:center;gap:14px;height:52px;padding:0 18px;position:absolute;left:0;right:0;border-bottom:1px solid var(--line);transition:background var(--dur-2)}
.hrow:hover{background:var(--c3)}
.hrow .fav{width:22px;height:22px;border-radius:var(--r-sm);display:grid;place-items:center;font-size:10px;font-weight:700;flex:none}
.hrow .t{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hrow .u{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}
.hrow .u .vchip{max-width:100%;overflow:hidden;text-overflow:ellipsis;display:inline-block;white-space:nowrap}
.hrow .tm{color:var(--tx3);font-size:11px;font-family:var(--mono);width:78px;text-align:right;flex:none}
.hrow .del{width:26px;height:26px;border-radius:var(--r);display:grid;place-items:center;color:var(--tx3);opacity:0;transition:opacity var(--dur-2),background var(--dur-2),color var(--dur-2);flex:none}
.hrow:hover .del{opacity:1}
.hrow .del:hover{background:var(--c4);color:var(--bad)}

/* extensions grid */
.exgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.ex{background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);padding:18px;transition:border-color var(--dur-2)}
.ex:hover{border-color:var(--line2)}
.ex-h{display:flex;align-items:flex-start;gap:13px;margin-bottom:12px}
.ex .logo{width:38px;height:38px;border-radius:var(--r);background:var(--c3);color:var(--tx2);display:grid;place-items:center;flex:none}
.ex .nm{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.ex-meta{font-size:10px;color:var(--tx3);margin-top:7px}
.ex-h > div{min-width:0}
.ex .by{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--tx3);margin-top:1px}
.ex .desc{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:12px;color:var(--tx2);line-height:1.5;margin-bottom:14px;min-height:36px}
.ex-f{display:flex;align-items:center;justify-content:space-between;padding-top:13px;border-top:1px solid var(--line)}
.ex .perm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;max-width:60%;font-size:11px;color:var(--tx3);display:flex;align-items:center;gap:5px}

/* popover */
.pop{position:absolute;z-index:60;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);box-shadow:0 24px 60px -10px color-mix(in srgb,var(--tx) 43%,transparent),0 0 0 1px rgba(0,0,0,.4);animation:pop var(--dur-3) var(--ease-out) both;overflow:hidden}
.pop-h{padding:14px 16px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}
.pop-h .ico{width:30px;height:30px;border-radius:var(--r);display:grid;place-items:center;flex:none}
.pop-h .t{font-size:13px;font-weight:600}
.pop-h .s{font-size:11px;color:var(--tx3);margin-top:1px}
.mitem{display:flex;align-items:center;gap:12px;height:36px;padding:0 12px;color:var(--tx);font-size:13px;border-radius:var(--r);transition:background var(--dur-2);margin:2px 6px}
.mitem:hover{background:var(--c3)}
.mitem .r{margin-left:auto;color:var(--tx3);font-size:11px;font-family:var(--mono)}
.mitem svg{color:var(--tx2)}
.msep{height:1px;background:var(--line);margin:6px 0}
.backdrop{position:fixed;inset:0;z-index:55}

/* command palette */
.cmdveil{position:absolute;inset:0;z-index:80;background:color-mix(in srgb,var(--tx) 24%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);display:flex;justify-content:center;padding-top:84px;animation:fade var(--dur-2) both}
.cmd.warm{width:min(900px,94%);height:min(590px,74vh);background:var(--c1);border:1px solid var(--line2);border-radius:14px;
  box-shadow:0 32px 90px -20px rgba(23,24,26,.35),0 4px 16px rgba(23,24,26,.08);display:flex;flex-direction:column;overflow:hidden;animation:pop .17s var(--ease-out) both;position:relative}
.cmd-in{display:flex;align-items:center;gap:12px;padding:16px 20px 12px;flex:none}
.cmd-in input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:17.5px;font-family:var(--sans);letter-spacing:-.01em}
.cmd-in input::placeholder{color:var(--tx3)}
.cin-ic{width:34px;height:34px;border-radius:var(--r);background:var(--c3);display:grid;place-items:center;color:var(--tx2);flex:none}
.cin-esc{font-size:10px;color:var(--tx3);border:1px solid var(--line);border-radius:var(--r-sm);padding:2px 6px}
.cmd-quick{display:flex;gap:6px;padding:0 20px 13px;border-bottom:1px solid var(--line);flex:none}
.qa{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--tx2);background:var(--c2);border:1px solid var(--line);border-radius:var(--r);padding:5px 10px;transition:background var(--dur-2),border-color var(--dur-2),color var(--dur-2)}
.qa:hover{background:var(--c3);border-color:var(--line2);color:var(--tx)}
.cmd-body{flex:1;display:flex;min-height:0}
.cmd-list{flex:1.45;overflow-y:auto;padding:8px 10px;min-width:0}
.cmd-detail{flex:1;border-left:1px solid var(--line);padding:26px 24px;display:flex;flex-direction:column;min-width:0;background:var(--c2);position:relative}
.cmd-grp{padding:12px 10px 5px;font-size:10px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:var(--tx3);display:flex;align-items:center;gap:7px}
.cmd-grp .gc{font-family:var(--mono);font-weight:500;background:var(--c3);border-radius:var(--r-sm);padding:1px 5px;letter-spacing:0;color:var(--tx3)}
.cmd-it{display:flex;align-items:center;gap:12px;padding:9px 11px;border-radius:var(--r);cursor:default;min-height:46px}
.cmd-it.sel{background:var(--ac-soft);box-shadow:inset 0 0 0 1px var(--ac-line)}
.cmd-it .ci{width:32px;height:32px;border-radius:var(--r);background:var(--c3);display:grid;place-items:center;color:var(--tx2);flex:none}
.cmd-it.sel .ci{background:color-mix(in srgb,var(--ac) 18%,transparent);color:var(--ac)}
.cmd-it .ct{flex:1;font-size:13.5px;color:var(--tx);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmd-it .cs{font-size:11.5px;color:var(--tx3);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cmd-it .hl{color:var(--ac);font-weight:600}
.cmd-it .tag2{font-size:10px;color:var(--tx3);font-family:var(--mono);flex:none}
.cmd-it .tag2.kb{border:1px solid var(--line);border-radius:var(--r-sm);padding:2px 6px;color:var(--tx3)}
.cmd-it.ans .ct{font-family:var(--mono);font-size:19px;font-weight:600;letter-spacing:-.01em}
.cmd-it.ans .ct .cs{font-family:var(--sans);font-size:11px;font-weight:400;color:var(--tx3);letter-spacing:0}
.cd-ic{width:52px;height:52px;border-radius:var(--r-lg);background:var(--c3);display:grid;place-items:center;color:var(--tx2);margin-bottom:16px}
.cd-t{font-size:16px;font-weight:600;letter-spacing:-.01em}
.cd-s{font-size:12px;color:var(--tx3);margin-top:5px;line-height:1.6}
.cd-prev{margin-top:18px;border:1px solid var(--line);border-radius:var(--r);background:var(--c1);padding:12px;display:flex;flex-direction:column;gap:7px}
.cd-pl{height:7px;border-radius:4px;background:var(--c3)}
.cd-meta{margin-top:auto;border-top:1px solid var(--line);padding-top:12px;display:flex;flex-direction:column;gap:7px}
.cd-row{display:flex;justify-content:space-between;font-size:11.5px;color:var(--tx3)}
.cd-row b{font-weight:500;color:var(--tx2)}
.cf-brand{display:flex;align-items:center;gap:7px;font-weight:600;color:var(--tx2)}
.cf-dot{width:7px;height:7px;border-radius:2px;background:var(--ac)}
.actpanel{position:absolute;right:16px;bottom:16px;width:200px;background:var(--c1);border:1px solid var(--line2);border-radius:var(--r-lg);padding:6px;box-shadow:0 20px 60px -16px rgba(23,24,26,.3);animation:pop var(--dur-2) both;z-index:5}
.ap-t{font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);padding:7px 10px 4px}
.ap-i{display:block;width:100%;text-align:left;padding:8px 10px;border-radius:var(--r);font-size:12.5px;color:var(--tx)}
.ap-i:hover{background:var(--c2)}
.cmd-foot{display:flex;align-items:center;gap:18px;padding:11px 20px;border-top:1px solid var(--line);color:var(--tx3);font-size:11px;flex:none;background:var(--c2)}
.cf-sp{flex:1}
.cf-act{display:flex;align-items:center;gap:6px;color:var(--tx3);font-size:11px;padding:4px 9px;border-radius:var(--r)}
.cf-act:hover{background:var(--c3);color:var(--tx)}

.typinghint{margin-top:12px;font-size:11px;color:var(--tx3);animation:rise .6s var(--dur-3) var(--ease-out) both}
.typinghint .mono{border:1px solid var(--line);border-radius:var(--r-sm);padding:1px 5px;font-size:10px}
.nova button:focus-visible,.nova a:focus-visible,.nova [role="switch"]:focus-visible{outline:2px solid var(--ac-line);outline-offset:1px;border-radius:var(--r)}
.nova input:focus-visible,.nova textarea:focus-visible{outline:none;border-color:var(--ac-line);box-shadow:0 0 0 3px var(--ac-soft)}
.findbar:focus-within,.sidep-s:focus-within,.tabsrch .ts-in:focus-within{border-color:var(--ac-line);box-shadow:0 0 0 3px var(--ac-soft)}
.tabsrch .ts-in:focus-within{border-radius:var(--r-lg) var(--r-lg) 0 0}

/* misc */
.btn{height:34px;padding:0 15px;border-radius:var(--r);font-size:13px;font-weight:500;display:inline-flex;align-items:center;gap:8px;transition:all var(--dur-2)}
.btn.pri{background:var(--ac);color:#fff}
.btn.pri:hover{filter:brightness(1.08)}
.btn.gho{background:var(--c2);border:1px solid var(--line);color:var(--tx)}
.btn.gho:hover{border-color:var(--line2);background:var(--c3)}
.btn.dgr{color:var(--bad)}
.btn.dgr:hover{background:rgba(248,113,113,.1)}
.tag{font-size:10px;font-weight:600;padding:2px 8px;border-radius:var(--r-sm);font-family:var(--mono)}
.tag.on{background:rgba(52,211,153,.14);color:var(--good)}
.tag.off{background:var(--c3);color:var(--tx3)}
.meter{height:6px;border-radius:4px;background:var(--c1);overflow:hidden}
.meter i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,var(--ac),#7b5cff)}

@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes pop{from{opacity:0;transform:scale(.97) translateY(-4px)}to{opacity:1;transform:none}}
@keyframes fade{from{opacity:0}to{opacity:1}}

/* ---- restored: perf pill, localhost strip, shield lines ---- */
.perfpill{display:flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 8px;border-radius:var(--r);font-family:var(--mono);font-size:11px;line-height:1;color:var(--tx3);transition:background var(--dur-2),color var(--dur-2);white-space:nowrap;flex:none}
.perfpill:hover{background:var(--c3);color:var(--tx2)}
.perfpill b{color:var(--tx2);font-weight:500;font-variant-numeric:tabular-nums}
.lhost{display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--c2);font-family:var(--mono);font-size:12px;color:var(--tx);transition:background var(--dur-2)}
.lhost:hover{background:var(--c3)}
.lhost .lv{width:6px;height:6px;border-radius:50%;background:var(--good);flex:none}
.lhost.off .lv{background:var(--c4)}
.lhost .ln{color:var(--tx3)}
.lhost .lt{margin-left:auto;font-size:11px;color:var(--tx3)}
.lhost.off .lt{color:var(--tx3)}
.local{display:flex;flex-direction:column;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden}
.sline{display:flex;align-items:center;gap:10px;padding:8px 14px;font-size:12px;border-bottom:1px solid var(--line)}
.sline:last-child{border-bottom:none}
.sline .sl-k{color:var(--tx2);flex:1}
.sline .sl-v{font-family:var(--mono);color:var(--tx);font-size:11px}
.vmini{font-family:var(--mono);font-size:12px;color:var(--tx3)}
.vmini b{color:var(--tx);font-weight:600;font-variant-numeric:tabular-nums}
.beta{font-family:var(--mono);font-size:9px;letter-spacing:.1em;color:var(--ac);border:1px solid var(--ac-line);border-radius:var(--r-sm);padding:2px 6px;vertical-align:middle}
/* pip mini player */
.pip{position:absolute;bottom:16px;right:16px;z-index:56;display:flex;align-items:center;gap:10px;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);padding:8px 10px 8px 12px;box-shadow:0 18px 48px -14px color-mix(in srgb,var(--tx) 34%,transparent);animation:pop var(--dur-3) both}
.pip .pt{font-size:11.5px;color:var(--tx2);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eq{display:flex;align-items:flex-end;gap:2px;height:12px}
.eq i{width:3px;border-radius:2px;background:var(--ac);animation:eqb 1s infinite ease-in-out}
.eq i:nth-child(1){height:60%;animation-delay:0s}
.eq i:nth-child(2){height:100%;animation-delay:var(--dur-3)}
.eq i:nth-child(3){height:45%;animation-delay:var(--dur-4)}
@keyframes eqb{0%,100%{transform:scaleY(.5)}50%{transform:scaleY(1)}}
/* history toolbar */
.htools{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.hsearch{flex:1;display:flex;align-items:center;gap:9px;height:34px;padding:0 12px;background:var(--c1);border:1px solid var(--line);border-radius:var(--r);transition:border-color var(--dur-3),box-shadow var(--dur-3)}
.hsearch input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:12.5px}
.hclear{height:34px;padding:0 14px;border-radius:var(--r);border:1px solid var(--line2);color:var(--tx2);font-size:12px;flex:none}
.hclear:hover{background:var(--c3);color:var(--bad)}
.hempty{padding:60px 0;text-align:center;color:var(--tx3);font-size:13px}
.spsq{width:18px;height:18px;border-radius:4px;display:grid;place-items:center;font-size:10px;font-weight:700;color:#fff;flex:none;text-transform:uppercase;box-shadow:inset 0 -1px 0 rgba(0,0,0,.15)}
.spn{max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.spch{color:var(--tx3);flex:none}
.avmenu{position:relative}
.av-sp{position:absolute;right:-1px;bottom:-1px;width:8px;height:8px;border-radius:4px;border:2px solid var(--c1);box-sizing:content-box}
.pop.acct{width:248px !important}
.pop.acct .mitem{height:27px;font-size:12px;gap:8px}
.pop.acct .mitem svg{width:14px;height:14px}
.pop.acct .msep{margin:3px 6px}
.pop.acct .mitem .r{font-size:10px}
.acct-id{display:flex;align-items:center;gap:9px;padding:10px 12px;border-bottom:1px solid var(--line)}
.acct-prof{display:flex;align-items:center;padding:4px 10px 5px}
.pf{width:20px;height:20px;border-radius:7px;color:#fff;font-size:9.5px;font-weight:700;display:grid;place-items:center;opacity:.45;transition:opacity var(--dur-2),box-shadow var(--dur-2)}
.pf:hover{opacity:.8}
.pf.on{opacity:1;box-shadow:0 0 0 2px var(--c1),0 0 0 3.5px var(--ac-line)}
.acct-id .t{font-size:12.5px;font-weight:600}
.acct-id .s{font-size:10.5px;color:var(--tx3);margin-top:1px}
.acct-l{font-size:9.5px;font-weight:600;color:var(--tx3);padding:5px 10px 3px;letter-spacing:.03em}
.bar-sep{width:1px;height:18px;background:var(--line2);flex:none;margin:0 4px;opacity:.7}
.zoomchip{height:22px;padding:0 7px;border-radius:var(--r-sm);border:1px solid var(--ac-line);background:var(--ac-soft);color:var(--ac);font-size:10.5px;flex:none;margin-left:auto;transition:filter var(--dur-2);-webkit-app-region:no-drag}
.zoomchip:hover{filter:brightness(1.08)}
.spdot{width:9px;height:9px;border-radius:4px;flex:none}
.avatar{width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:10px;line-height:28px;font-weight:600;font-family:var(--mono);color:var(--tx2);background:var(--c3);border:1px solid var(--line2);flex:none;transition:border-color var(--dur-2),color var(--dur-2);text-transform:uppercase}
.avatar:hover{border-color:var(--ac-line);color:var(--tx)}
.little{position:absolute;right:48px;bottom:48px;width:560px;height:380px;z-index:58;background:var(--c1);border:1px solid var(--line2);border-radius:var(--r-lg);overflow:hidden;display:flex;flex-direction:column;box-shadow:0 40px 100px -20px color-mix(in srgb,var(--tx) 40%,transparent);animation:pop var(--dur-3) both}
.little-h{display:flex;align-items:center;gap:9px;height:34px;padding:0 8px 0 12px;border-bottom:1px solid var(--line);background:var(--c2);flex:none;font-size:11px}
.little-h .u{font-family:var(--mono);color:var(--tx3);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.little-h .lb{font-size:10px;color:var(--ac);border:1px solid var(--ac-line);border-radius:var(--r-sm);padding:2px 7px}
.little .scroll{flex:1}
/* ===== Nova: project inspector ===== */
.si{position:absolute;top:44px;right:0;bottom:0;width:340px;z-index:60;background:var(--c1);border-left:1px solid var(--line2);display:flex;flex-direction:column;animation:slidein var(--dur-3) var(--ease-out) both;box-shadow:-24px 0 60px -30px color-mix(in srgb,var(--tx) 31%,transparent)}
.si-h{display:flex;align-items:center;gap:9px;height:44px;padding:0 14px;border-bottom:1px solid var(--line);flex:none}
.si-t{font-size:13px;font-weight:600}
.si-badge{font-size:9px;letter-spacing:.08em;color:var(--ac);border:1px solid var(--ac-line);border-radius:var(--r-sm);padding:2px 6px}
.si-body{flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:16px}
.si-sec{display:flex;flex-direction:column;gap:1px}
.si-kv{display:flex;justify-content:space-between;gap:12px;padding:4px 0;font-size:11.5px;color:var(--tx3);border-bottom:1px solid var(--line)}
.si-kv b{color:var(--tx2);font-weight:500;text-align:right}
.si-note{font-size:11px;color:var(--tx3);line-height:1.6;padding:6px 0}
.si-note b{color:var(--tx2);font-weight:500}
.si-add{color:var(--ac);font-size:11px;margin-left:4px}
.si-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--tx3);margin:0 2px}
.si-dot.on{background:var(--good)}
.si-bud{display:flex;align-items:center;gap:9px;padding:5px 0;font-size:11px;color:var(--tx3)}
.si-bud>span:first-child{width:104px;flex:none}
.si-bar{flex:1;height:5px;border-radius:4px;background:var(--c3);overflow:hidden}
.si-bar i{display:block;height:100%;background:var(--ac);border-radius:4px}
.si-bud b{font-weight:400;color:var(--tx2);flex:none}
.si-foot{display:flex;flex-wrap:wrap;gap:6px;padding:11px 14px;border-top:1px solid var(--line);flex:none}
.si-foot .hclear{height:26px;padding:0 10px;font-size:11.5px}
/* share sheet */
.sh-row{display:flex;align-items:center;gap:9px;padding:6px 0;font-size:12.5px;color:var(--tx2);border-bottom:1px solid var(--line)}
.sh-row input{accent-color:var(--ac)}
.sh-row.lock{color:var(--tx3)}
.sh-link{font-size:11.5px;color:var(--ac);background:var(--ac-soft);border:1px solid var(--ac-line);border-radius:var(--r);padding:8px 11px}
.sh-link.dead{color:var(--tx3);background:var(--c2);border-color:var(--line);text-decoration:line-through}
/* ===== time machine ===== */
.tm-wrap{display:flex;gap:18px;align-items:flex-start}
.tm-line{width:300px;flex:none;display:flex;flex-direction:column;gap:2px}
.tm-snap{display:grid;grid-template-columns:14px 1fr auto;grid-template-areas:"d e t" ". x x";align-items:center;gap:2px 8px;text-align:left;padding:9px 11px;border-radius:var(--r);border:1px solid transparent}
.tm-snap:hover{background:var(--c2)}
.tm-snap.on{background:var(--c2);border-color:var(--ac-line)}
.tm-dot{grid-area:d;width:8px;height:8px;border-radius:50%;background:var(--c4)}
.tm-snap.on .tm-dot{background:var(--ac)}
.tm-ev{grid-area:e;font-size:12.5px;color:var(--tx)}
.tm-t{grid-area:t;font-size:10px;color:var(--tx3)}
.tm-d{grid-area:x;font-size:11px;color:var(--tx3)}
.tm-view{flex:1;border:1px solid var(--line);border-radius:var(--r-lg);padding:16px 18px;background:var(--c2)}
.tm-prev{display:flex;flex-direction:column;gap:2px;padding:6px 0 10px}
.tm-topo{display:flex;align-items:center;gap:4px;padding-bottom:12px}
.tm-topo i{width:26px;height:12px;border-radius:4px;background:var(--c3);display:block}
.tm-topo i.pin{width:12px;background:var(--ac-soft);border:1px solid var(--ac-line)}
.tm-topo .mono{margin-left:8px;font-size:10.5px;color:var(--tx3)}
.tm-diff{display:flex;flex-direction:column;gap:7px;padding:10px 0;font-size:12px}
.tm-diff .add{color:var(--good)}
.tm-diff .rem{color:var(--bad)}
.tm-diff .mov{color:var(--warn)}
.tm-acts{display:flex;gap:7px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--line)}
/* ===== resource truth center ===== */
.rt-sum{font-size:11.5px;color:var(--tx3);margin-bottom:14px}
.rt-hd{display:grid;grid-template-columns:2.2fr .8fr .55fr .55fr .8fr 1.1fr;gap:8px;padding:6px 12px;--num:1;font-size:10px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--tx3);border-bottom:1px solid var(--line)}
.rt-row{display:grid;grid-template-columns:2.2fr .8fr .55fr .55fr .8fr 1.1fr;gap:8px;padding:8px 12px;font-size:12px;border-bottom:1px solid var(--line);align-items:center;cursor:default}
.rt-row:hover{background:var(--c2)}
.rt-row.on{background:var(--c2)}
.rt-hd span:nth-child(n+2):nth-child(-n+5),.rt-row>.mono{text-align:right;font-variant-numeric:tabular-nums}
.rt-row .o{color:var(--tx);display:flex;align-items:center;gap:8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rt-kind{font-size:9px;color:var(--tx3);border:1px solid var(--line);border-radius:4px;padding:1px 5px;font-style:normal}
.rt-st{font-size:11px;display:flex;align-items:center;gap:6px}
.rt-st.active{color:var(--good)}
.rt-st.frozen{color:var(--tx3)}
.rt-st.protected{color:var(--warn)}
.rt-prot{font-size:9px;color:var(--warn);border:1px solid color-mix(in srgb,var(--warn) 40%,transparent);border-radius:4px;padding:1px 5px;font-style:normal}
.rt-detail{padding:4px 12px 12px;border-bottom:1px solid var(--line);background:var(--c2)}
/* ===== agent mode ===== */
.ag-grid{display:flex;gap:16px;align-items:stretch}
.ag-task{width:100%;background:var(--c1);border:1px solid var(--line);border-radius:var(--r);padding:10px 12px;color:var(--tx);font:inherit;font-size:12.5px;line-height:1.6;outline:none;resize:vertical}
.ag-task:focus{border-color:var(--ac-line)}
.ag-step{display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r);font-size:12px;color:var(--tx2)}
.ag-step.running{border-color:var(--ac-line);background:var(--ac-soft)}
.ag-step.done{opacity:.7}
.ag-n{width:14px;color:var(--tx3);flex:none}
.ag-txt{flex:1}
.ag-cap.risk{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 40%,transparent)}
.ag-st{width:14px;color:var(--good)}
.ag-post{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--tx2);padding-top:8px}
/* ===== research canvas ===== */
.cv{display:flex;flex-direction:column;height:100%;min-height:0}
.cv-bar{display:flex;align-items:center;gap:10px;height:42px;padding:0 14px;border-bottom:1px solid var(--line);flex:none}
.cv-ground{display:flex;align-items:center;gap:6px;font-size:10px;color:var(--ac);border:1px solid var(--ac-line);border-radius:var(--r-sm);padding:3px 8px}
.cv-body{flex:1;display:flex;min-height:0}
.cv-grid{flex:1;display:grid;gap:1px;background:var(--line);min-height:0;min-width:0}
.cv-grid.n2{grid-template-columns:1fr 1fr}
.cv-grid.n3{grid-template-columns:1fr 1fr 1fr}
.cv-grid.n4{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.cv-pane{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--ink)}
.cv-ph{display:flex;align-items:center;height:30px;padding:0 10px;font-size:10.5px;color:var(--tx3);border-bottom:1px solid var(--line);flex:none;background:var(--c1)}
.cv-pb{flex:1;overflow-y:auto;min-height:0}
.cv-rail{width:272px;flex:none;background:var(--c1);border-left:1px solid var(--line);padding:12px 14px;display:flex;flex-direction:column;gap:10px;overflow-y:auto}
.cv-cap{border:1px solid var(--line);border-radius:var(--r);padding:9px 11px}
.cv-cap .q{font-size:11.5px;color:var(--tx);line-height:1.55}
.cv-cap .m{font-size:9.5px;color:var(--tx3);margin-top:5px}
.cv-conflict{display:flex;gap:8px;font-size:11px;color:var(--tx2);line-height:1.5;border:1px solid color-mix(in srgb,var(--warn) 35%,transparent);border-radius:var(--r);padding:9px 11px;background:color-mix(in srgb,var(--warn) 6%,transparent)}
/* ===== migration ===== */
.mg-pick{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0 4px}
.mg-src{height:34px;padding:0 16px;border:1px solid var(--line);border-radius:var(--r);font-size:12.5px;color:var(--tx2)}
.mg-src:hover{background:var(--c2)}
.mg-src.on{border-color:var(--ac-line);background:var(--ac-soft);color:var(--tx)}
.mg-row{display:flex;align-items:center;gap:11px;padding:9px 2px;font-size:12px;border-bottom:1px solid var(--line)}
.card .mg-row:last-child{border-bottom:none}
.mg-row .k{color:var(--tx);flex:none;min-width:220px}
.mg-row .st{font-size:10px;color:var(--tx3);flex:none;width:86px}
.mg-row .w{color:var(--tx3);font-size:11px}
/* ===== causal ===== */
.cz{border-bottom:1px solid var(--line)}
.cz-q{display:block;width:100%;text-align:left;padding:8px 4px;font-size:12px;color:var(--tx2)}
.cz-q:hover{color:var(--tx)}
.cz-q.on{color:var(--ac)}
.cz-chain{padding:2px 4px 10px;font-size:11px;color:var(--tx3);line-height:1.7}
.cz-l:first-child{color:var(--tx2)}
/* ===== a11y reading order ===== */
.a11y-order{position:absolute;left:16px;top:60px;z-index:56;display:flex;flex-direction:column;gap:5px;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r);padding:10px 12px;font-size:10.5px;color:var(--tx2);box-shadow:0 18px 48px -14px color-mix(in srgb,var(--tx) 31%,transparent)}
.a11y-order span{display:flex;align-items:center;gap:7px}
.a11y-order span::before{content:"";width:6px;height:6px;border-radius:2px;background:var(--ac)}
.a11y-order i{font-style:normal;color:var(--tx3);font-size:9.5px;padding-top:4px;border-top:1px solid var(--line);margin-top:3px}
/* ===== theme studio ===== */
.th-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.th-card{display:flex;flex-direction:column;align-items:flex-start;gap:8px;border:1px solid var(--line);border-radius:var(--r-lg);padding:13px 14px;background:var(--c2);transition:border-color var(--dur-2),transform var(--dur-2)}
.th-card:hover{border-color:var(--line2);transform:translateY(-1px)}
.th-card.on{border-color:var(--ac-line);box-shadow:0 0 0 3px var(--ac-soft)}
.th-sw{display:flex;gap:4px}
.th-sw i{width:16px;height:16px;border-radius:var(--r-sm);border:1px solid rgba(128,128,128,.25)}
.th-n{font-size:12.5px;color:var(--tx);font-weight:500}
.th-by{font-size:9px;color:var(--tx3);letter-spacing:.06em}
.th-json{border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden;background:var(--c1)}
.th-json.err{border-color:color-mix(in srgb,var(--bad) 50%,transparent)}
.th-json textarea{width:100%;background:none;border:none;outline:none;resize:vertical;color:var(--tx);font-family:var(--mono);font-size:12px;line-height:1.7;padding:12px 14px;display:block}
.th-json-bar{display:flex;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid var(--line);background:var(--c2)}
.hp-in{width:210px;background:var(--c1);border:1px solid var(--line);border-radius:var(--r);padding:7px 10px;outline:none;color:var(--tx);font-size:11.5px}
.hp-in:focus{border-color:var(--ac-line)}
.hp-note{height:26px;display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--tx3);border-bottom:1px solid var(--line);background:var(--c1);flex:none}
.dashhead{width:100%;max-width:640px;padding:60px 0 8px}
.dh-t{font-size:26px;font-weight:600;letter-spacing:-.02em}
.dh-s{font-size:11px;color:var(--tx3);margin-top:6px}
/* ===== compact density ===== */
.nova.compact .bar{height:38px}
.nova.compact .ttab{height:21px;font-size:11px}
.nova.compact .ib{width:26px;height:26px}
.nova.compact .mitem{padding:6px 10px;font-size:12px}
.nova.compact .row{padding:10px 14px}
/* ===== agent presence in the tab strip ===== */
.ttab.agenton{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ac) 55%,transparent)}
.gpill.agenton{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ac) 60%,transparent)}
.ttab.agentwait{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--warn) 70%,transparent)}
.agdot{width:5px;height:5px;border-radius:50%;background:var(--ac);flex:none;margin-left:1px;animation:agpulse 1.5s ease-in-out infinite}
.ttab.agentwait .agdot{background:var(--warn);animation-duration:.7s}
@keyframes agpulse{0%,100%{opacity:.35;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
.nova.compact .pane-h{height:26px;font-size:10.5px;padding:0 4px 0 10px}
.nova.compact .pane-divider{width:7px;margin:0 -3px}
.nova.compact .pane-divider::after{height:28px}
@keyframes chipin{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}
.ttab.dragging{z-index:20;transform:scale(1.045);box-shadow:0 10px 26px -8px color-mix(in srgb,var(--tx) 34%,transparent);cursor:grabbing;opacity:.97}
.nova.light .ttab.dragging{box-shadow:0 10px 26px -8px rgba(30,30,60,.35)}
.ttab.closing{max-width:0!important;min-width:0!important;padding-left:0!important;padding-right:0!important;opacity:0;border-color:transparent!important;pointer-events:none;transition:max-width var(--dur-3) var(--ease-inout),padding var(--dur-3),opacity var(--dur-2)}
body.tdrag{user-select:none;cursor:grabbing}
body.tdrag .ttab{cursor:grabbing}
.dropspaces{position:absolute;top:48px;left:50%;transform:translateX(-50%);z-index:70;display:flex;align-items:center;gap:8px;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);padding:8px 12px;box-shadow:0 20px 50px -14px color-mix(in srgb,var(--tx) 34%,transparent);animation:pop var(--dur-3) both}
.ds-l{font-size:10.5px;color:var(--tx3)}
.dropsp{display:flex;align-items:center;gap:7px;height:28px;padding:0 12px;border-radius:var(--r);border:1px dashed var(--line2);font-size:11.5px;color:var(--tx2);transition:border-color var(--dur-2),background var(--dur-2),transform var(--dur-2)}
.dropsp.hot{border-color:var(--ac);border-style:solid;background:var(--ac-soft);color:var(--tx);transform:scale(1.05)}
/* ---- no-shift chip geometry ---- */
.ttab{display:flex;align-items:center;gap:6px;height:24px;padding:0 9px;border-radius:var(--r);color:var(--tx2);font-size:12px;line-height:1;transition:background var(--dur-2),color var(--dur-2);cursor:default;animation:chipin var(--dur-3) var(--ease-out);position:relative;flex:1 1 116px;min-width:70px;max-width:156px;overflow:hidden;padding-right:24px;-webkit-app-region:no-drag}
.ttabs .ovf,.ttabs .gpill,.ttabs .trun{-webkit-app-region:no-drag}
.ttab.on .ttl{cursor:text}
.ttab.on .tst{position:relative}
.tsearch{position:absolute;inset:-2px;z-index:1;display:grid;place-items:center;background:var(--c1);color:var(--ac);opacity:0;transition:opacity var(--dur-2);border-radius:4px}
.ttab.on:hover .tsearch{opacity:1}
.ttab.on:hover{box-shadow:inset 0 0 0 1.5px var(--ac-line)}
.ttab .ttl{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.ttab .xc::after,.aud::after{content:"";position:absolute;inset:-5px;border-radius:inherit}
.ttab .xc{width:16px;height:16px;border-radius:4px;display:grid;place-items:center;place-content:center;line-height:0;flex:none;opacity:0;transition:opacity var(--dur-2),background var(--dur-2);position:absolute;right:5px;top:50%;transform:translateY(-50%);overflow:hidden}
.ttab:hover .xc,.ttab.on .xc{opacity:.75}
.ttab .kbd{font-size:9px;color:var(--tx3);border:1px solid var(--line);border-radius:4px;padding:1px 4px;font-family:var(--mono);flex:none;display:none}
.ttab.on{background:var(--c3);color:var(--tx);box-shadow:inset 0 0 0 1px var(--line2)}
.ttab.on::before{content:"";position:absolute;inset:-7px -10px;border-radius:inherit;background:radial-gradient(60% 90% at 50% 100%,color-mix(in srgb,var(--ac) 16%,transparent),transparent 72%);pointer-events:none;z-index:-1}
.nova.light .ttab.on{background:var(--c1);box-shadow:inset 0 0 0 1px var(--line2),0 1px 3px rgba(23,24,26,.08),0 1px 1px rgba(23,24,26,.04)}
.nova.light .ttab:not(.on):hover .ttl{color:var(--tx)}
.ttab:not(.on):hover{background:var(--c2)}
.tst{width:14px;height:14px;flex:none;display:grid;place-items:center;place-content:center;line-height:0;overflow:hidden}
.tdot{width:5px;height:5px;border-radius:50%;background:transparent}
.tfav{border-radius:4px;display:block;object-fit:cover}
.tspin{width:9px;height:9px;border-radius:50%;border:1.5px solid var(--ac-soft);border-top-color:var(--ac);animation:tsp .7s linear infinite}
@keyframes tsp{to{transform:rotate(360deg)}}
.terr{width:6px;height:6px;border-radius:50%;background:var(--bad)}
.ttab.err .ttl{color:var(--tx2)}
/* ---- overflow ---- */
.ovf{display:flex;align-items:center;justify-content:center;gap:4px;height:28px;min-width:28px;padding:0 7px;border-radius:var(--r);color:var(--tx3);line-height:0;flex:none;border:1px solid var(--line);-webkit-app-region:no-drag}
.ovf:hover{background:var(--c2);color:var(--tx2)}
.ovf.on{background:var(--c3);color:var(--tx)}
.ovf .mono{font-size:10px;line-height:1}
.mitem.ovf-in{padding-left:22px}
/* ---- frozen-neighbor drag ---- */
.ttab.ghost{opacity:.3}
.dragproxy{position:absolute;top:0;left:0;z-index:90;pointer-events:none;display:flex;align-items:center;gap:8px;height:28px;padding:0 12px;border-radius:var(--r);background:var(--c3);border:1px solid var(--line2);color:var(--tx);font-size:12.5px;box-shadow:0 14px 34px -10px color-mix(in srgb,var(--tx) 37%,transparent);white-space:nowrap;will-change:transform}
.nova.light .dragproxy{box-shadow:0 14px 34px -10px rgba(30,30,60,.4)}
.dropcue{position:absolute;top:7px;bottom:7px;left:0;width:2px;border-radius:2px;background:var(--ac);opacity:0;pointer-events:none;transition:transform .09s linear,opacity var(--dur-2);will-change:transform}
body.tdrag .ttab:hover{background:transparent}
body.tdrag .ttab.on:hover{background:var(--c3)}
body.tdrag .ttab .xc{opacity:0!important}
body.tdrag .tseg:hover{border-color:var(--line)}
body.tdrag .newtab:hover,body.tdrag .ovf:hover{background:transparent;color:var(--tx3)}
.ttab.kin{background:var(--c2)}
.ttab.kin.on{background:var(--c3)}
/* ---- hero submit ---- */
.go{width:32px;height:32px;border-radius:var(--r);display:grid;place-items:center;background:var(--c3);color:var(--tx3);border:none;flex:none;transition:background var(--dur-3),color var(--dur-3),transform var(--dur-2)}
.go.live{background:var(--ac);color:#fff}
.go.live:hover{transform:scale(1.05)}
.go.live:active{transform:scale(.97)}
/* ---- vtabs parity ---- */
.vtab{display:flex;align-items:center;gap:8px;height:27px;padding:0 26px 0 7px;border-radius:var(--r-sm);color:var(--tx3);font-size:12.5px;cursor:default;transition:background var(--dur-2),color var(--dur-2);position:relative}
.vtab .tst{flex:none}
.vtab .xc{width:16px;height:16px;border-radius:4px;display:grid;place-items:center;place-content:center;line-height:0;flex:none;opacity:0;transition:opacity var(--dur-2);position:absolute;right:5px;top:50%;transform:translateY(-50%);overflow:hidden}
.vtab:hover .xc,.vtab.on .xc{opacity:.75}
.vtab.on{background:var(--c3);color:var(--tx);box-shadow:inset 0 0 0 1px var(--line2)}
.vtab.err .ttl{color:var(--tx2);text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--bad) 45%,transparent);text-decoration-thickness:1px}
/* ---- groups v4: one element type ---- */
.ttab.kin .gdot,.vtab:hover .gdot{transform:scale(1.35)}
.gdot{width:6px;height:6px;border-radius:50%;flex:none;transition:transform var(--dur-2)}
.ttab.fold.droptarget{box-shadow:inset 0 0 0 1.5px var(--ac);background:var(--ac-soft)}
.ttab.fold{cursor:default}
.ttab.fold .ttl{color:var(--tx2)}
.fold-n{font-size:9.5px;color:var(--tx2);flex:none}
.fold-x{position:absolute;right:7px;top:50%;transform:translateY(-50%);color:var(--tx3);opacity:.45;transition:opacity var(--dur-2)}
.ttab.fold:hover .fold-x,.vtab.fold:hover .fold-x{opacity:.8}
.vtab.fold .ttl{color:var(--tx2)}
/* ---- groups v6: inline pill, tinted run — the label lives in the flow ---- */
.trun .ttab{animation:chipin var(--dur-3) var(--ease-out) both}
@keyframes chipin{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:none}}
.trun{display:flex;align-items:center;gap:2px;min-width:0;max-width:100%;overflow:hidden;flex:1 1 auto;padding:2px 3px;border-radius:calc(var(--r) + 2px);background:color-mix(in srgb,var(--gc) 7%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--gc) 16%,transparent)}
.gpill{display:flex;align-items:center;height:20px;padding:0 9px;border-radius:var(--r-sm);flex:none;background:color-mix(in srgb,var(--gc) 15%,transparent);color:var(--gc);font-size:10.5px;font-weight:650;letter-spacing:.01em;white-space:nowrap;cursor:pointer;transition:background var(--dur-2)}
.gpill:hover{background:color-mix(in srgb,var(--gc) 26%,transparent)}
.gpill .gp-c{width:0;opacity:0;margin-left:0;transition:width var(--dur-2),opacity var(--dur-2),margin-left var(--dur-2);transform:rotate(180deg)}
.gpill:hover .gp-c{width:10px;opacity:.9;margin-left:4px}
body.tdrag .gpill{cursor:grabbing}
.nova.light .gpill{color:color-mix(in srgb,var(--gc) 78%,#000)}
.vrun-l{display:flex;align-items:center;gap:6px;width:100%;text-align:left;padding:9px 10px 4px;margin:0;border:none;background:none;font-size:8.5px;font-weight:650;letter-spacing:.09em;text-transform:uppercase;color:var(--gc);opacity:.65;transition:opacity var(--dur-2)}
.vrun-l:hover{opacity:1}
.vrun-l::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,color-mix(in srgb,var(--gc) 55%,transparent),color-mix(in srgb,var(--gc) 12%,transparent))}
/* ---- base-page polish ---- */
.ptitle{font-size:22px;font-weight:600;letter-spacing:-.02em;margin-bottom:6px;display:flex;align-items:center;gap:10px}
.ab-hero{padding:26px;display:flex;gap:20px;align-items:center}
.ab-name{font-size:19px;font-weight:600;letter-spacing:-.01em;display:flex;align-items:center;gap:8px}
.ab-tag{color:var(--tx2);font-size:13px;margin-top:5px;line-height:1.55}
.ab-chips{display:flex;gap:6px;margin-top:12px;flex-wrap:wrap}
.ab-chip{display:inline-flex;align-items:center;gap:5px;font-size:10px;color:var(--tx3);border:1px solid var(--line);border-radius:var(--r-sm);padding:3px 8px}
.ab-chip.up{color:var(--good);border-color:color-mix(in srgb,var(--good) 30%,transparent)}
.ab-grid{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden}
.ab-cell{background:var(--c2);padding:16px 18px}
.ab-cell .t{font-size:13px;font-weight:550;margin-bottom:5px}
.ab-cell .d{font-size:12px;color:var(--tx3);line-height:1.6}
.hday{width:74px;flex:none;font-size:10px;color:var(--tx3);text-align:left}
.dl-head{display:flex;align-items:center;margin-bottom:10px;font-size:11px;color:var(--tx3)}
.dl-row.blocked .dl-mid{opacity:.7}
/* ---- agent page v2 ---- */
.ag-card{flex:1;min-width:0;background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);padding:16px 18px;display:flex;flex-direction:column}
.ag-ch{font-size:12.5px;font-weight:550;color:var(--tx3);margin-bottom:12px}
.ag-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:auto;padding-top:14px;border-top:1px solid var(--line)}
.hclear.pri{color:var(--ac);border-color:var(--ac-line)}
.hclear.pri:disabled{opacity:.45}
.ag-empty{border:1px dashed var(--line2);border-radius:var(--r);padding:18px 16px;font-size:12px;color:var(--tx3);line-height:1.65;margin-bottom:14px}
.ag-empty .mono{font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px;color:var(--tx3)}
.ag-steps{display:flex;flex-direction:column;gap:5px;margin-bottom:12px}
.ag-cap{font-size:9.5px;color:var(--good);border:1px solid color-mix(in srgb,var(--good) 35%,transparent);border-radius:var(--r-sm);padding:1px 0;width:64px;text-align:center;flex:none}
/* ---- attio-grade buttons & focus ---- */
.btn-pri{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 13px;border-radius:var(--r);background:var(--ac);color:#fff;font-size:12.5px;font-weight:550;transition:filter var(--dur-2),transform var(--dur-2);border:1px solid color-mix(in srgb,var(--ac) 85%,#000)}
.btn-pri:hover{filter:brightness(1.06)}
.btn-pri:active{transform:scale(.985)}
.btn-pri:disabled{opacity:.5}
.btn-pri .kbd,.hclear .kbd{border-color:transparent;background:rgba(255,255,255,.2);color:inherit;font-size:9.5px;padding:1px 5px}
.hclear .kbd{background:var(--c3);color:var(--tx3)}
.nova.light .pop,.nova.light .modal,.nova.light .cmd{box-shadow:0 18px 48px -12px rgba(23,24,26,.18),0 2px 8px rgba(23,24,26,.06)}
.nova.light .card{background:var(--c1)}
.nova.light .bar{background:var(--c1)}
.nova.light .vtabs{background:var(--c2)}
.ag-task:focus,.hp-in:focus,.th-json textarea:focus,.hsearch.focus,.ag-task:focus-visible{border-color:var(--ac-line);box-shadow:0 0 0 3px var(--ac-soft)}
.vchip{display:inline-flex;align-items:center;border-radius:var(--r-sm);padding:1px 7px;background:var(--ac-soft);color:var(--ac);font-size:11.5px;font-family:var(--mono)}
/* ---- page header system ---- */
.phead{position:sticky;top:0;z-index:6;background:color-mix(in srgb,var(--ink) 92%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line);flex:none}
.pcol{width:100%;max-width:var(--colw,880px);margin:0 auto;min-width:0}
.phead-in{display:flex;align-items:center;gap:10px;height:54px}
.ph-acts .hclear,.ph-acts .btn-pri,.ph-acts button{height:28px}
.ph-t{font-size:15px;font-weight:600;letter-spacing:-.01em}
.ph-chip{font-size:10px;color:var(--tx3);border:1px solid var(--line);border-radius:var(--r-sm);padding:2px 7px;background:var(--c2)}
.ph-acts{margin-left:auto;display:flex;align-items:center;gap:8px}
.page .phead{margin:0 -40px}
/* ---- table footers ---- */
.tfoot{display:flex;align-items:center;gap:14px;padding:10px 16px;font-size:11px;color:var(--tx3);border-top:1px solid var(--line);background:var(--c2)}
.tfoot .mono{font-variant-numeric:tabular-nums}
/* ---- floating selection toolbar ---- */
.selbar{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);z-index:80;display:flex;align-items:center;gap:4px;background:var(--c1);border:1px solid var(--line2);border-radius:var(--r-lg);padding:6px 8px;box-shadow:0 20px 50px -12px rgba(23,24,26,.28),0 3px 10px rgba(23,24,26,.08);animation:pop var(--dur-3) both}
.selbar .n{display:flex;align-items:center;gap:6px;background:var(--ac);color:#fff;font-size:11.5px;font-weight:600;border-radius:var(--r);padding:5px 10px;margin-right:4px}
.selbar .hclear{height:28px}
.selbar .x{width:26px;height:26px;border-radius:var(--r-sm);display:grid;place-items:center;color:var(--tx3)}
.selbar .x:hover{background:var(--c3);color:var(--tx)}
/* ---- row selection circles (history) ---- */
.hrow .sel{width:16px;height:16px;border-radius:50%;border:1.5px solid var(--line2);flex:none;display:grid;place-items:center;opacity:0;transition:opacity var(--dur-2),background var(--dur-2),border-color var(--dur-2);background:var(--c1)}
.hrow:hover .sel,.hrow .sel.on{opacity:1}
.hrow .sel.on{background:var(--ac);border-color:var(--ac);color:#fff}
.hrow.selected{background:var(--ac-soft)}
.vdragproxy{position:absolute;z-index:120;pointer-events:none;background:var(--c1);border:1px solid var(--line2);box-shadow:0 14px 34px -10px color-mix(in srgb,var(--tx) 35%,transparent);opacity:.95}
.vsec.vdrop{outline:1.5px solid var(--ac);outline-offset:2px;border-radius:var(--r);background:var(--ac-soft)}
.vtab.vbefore{box-shadow:inset 0 2px 0 var(--ac)}
.vtab.ghost{opacity:.35}
.urlpeek{position:absolute;left:10px;bottom:10px;z-index:60;max-width:46%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--c1);border:1px solid var(--line2);border-radius:var(--r-sm);padding:4px 9px;font-size:10.5px;color:var(--tx2);box-shadow:0 6px 18px -6px color-mix(in srgb,var(--tx) 25%,transparent);animation:fade var(--dur-2) both;pointer-events:none}
/* ---- error page ---- */
.errwrap{max-width:460px;margin:11vh auto 0;display:flex;flex-direction:column;align-items:flex-start;gap:0}
.err-ic{width:56px;height:56px;border-radius:var(--r-lg);background:var(--c2);border:1px solid var(--line);display:grid;place-items:center;color:var(--tx3);margin-bottom:20px}
.err-t{font-size:20px;font-weight:600;letter-spacing:-.01em}
.err-s{font-size:13px;color:var(--tx2);line-height:1.65;margin-top:9px}
.err-acts{display:flex;gap:8px;margin-top:22px;flex-wrap:wrap}
.err-note{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--tx3);margin-top:22px}
.err-more{margin-top:16px;font-size:10.5px;color:var(--tx3);text-decoration:underline;text-underline-offset:3px}
.err-more:hover{color:var(--tx)}
.err-det{margin-top:10px;font-size:10.5px;color:var(--tx3);border:1px solid var(--line);border-radius:var(--r);padding:9px 11px;background:var(--c2);line-height:1.7}
/* ================= premium feel pass ================= */
.nova::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:1;background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\");opacity:.022;mix-blend-mode:overlay}
.nova.light::after{opacity:.028}
/* text selection carries the brand (and the space tint) */
.nova ::selection{background:color-mix(in srgb,var(--ac) 25%,transparent);color:var(--tx)}
/* themed scrollbars — thin, quiet, alive on hover */
.nova *{scrollbar-width:thin;scrollbar-color:var(--c4) transparent}
.nova ::-webkit-scrollbar{width:9px;height:9px}
.nova ::-webkit-scrollbar-track{background:transparent}
.nova ::-webkit-scrollbar-thumb{background:var(--c4);border-radius:7px;border:2.5px solid transparent;background-clip:content-box}
.nova ::-webkit-scrollbar-thumb:hover{background:var(--line2);border:2px solid transparent;background-clip:content-box}
/* cards lit from above — the single strongest "expensive" cue */
.card,.ag-card,.hlist,.tm-view,.ab-hero{box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}
.nova.light .card,.nova.light .ag-card,.nova.light .hlist,.nova.light .tm-view,.nova.light .ab-hero{box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(23,24,26,.04)}
/* physical press — everything interactive gives 2% */
.hclear:active,.btn-pri:active,.chip:active,.ib:active,.mitem:active,.qa:active,.th-card:active,.q:active,.spacepill:active,.vnew-top:active{transform:scale(.975)}
.hclear,.chip,.ib,.mitem,.qa,.th-card,.spacepill,.vnew-top{transition:background var(--dur-2),border-color var(--dur-2),color var(--dur-2),transform var(--dur-1)}
/* page entrances — content rises into place, children stagger */
.page{min-height:100%;display:flex;padding-top:0;animation:pagein .28s var(--ease-out) both}
@keyframes pagein{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
.pbody>*{animation:rowin .32s var(--ease-out) both}
.pbody>*:nth-child(1){animation-delay:.02s}.pbody>*:nth-child(2){animation-delay:.05s}
.pbody>*:nth-child(3){animation-delay:var(--dur-1)}.pbody>*:nth-child(4){animation-delay:.11s}
.pbody>*:nth-child(5){animation-delay:var(--dur-2)}.pbody>*:nth-child(6){animation-delay:.17s}
.pbody>*:nth-child(n+7){animation-delay:.19s}
@keyframes rowin{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
/* interactive rows announce themselves */
.mitem,.hrow,.dl-row,.vtab,.cmd-it,.rt-row{cursor:default}
.hclear,.btn-pri,.chip,.ib,.qa,.q,.th-card,.spacepill,.vnew-top,.pnav a,.vsec-h{cursor:pointer}
/* the professional tell: motion respects the person */
@media (prefers-reduced-motion:reduce){
  .nova *,.nova *::before,.nova *::after{animation-duration:.001s !important;animation-delay:0s !important;transition-duration:.001s !important}
}
/* ===== inspector dock ===== */
/* ---- spaces ---- */
.spaces{display:flex;gap:3px;flex:none;align-items:center}
.sp{display:flex;align-items:center;gap:6px;height:24px;padding:0 7px;border-radius:var(--r);transition:background var(--dur-2)}
.sp:hover{background:var(--c3)}
.sp .spd{width:9px;height:9px;border-radius:4px;background:var(--st);opacity:.5;transition:opacity var(--dur-2)}
.sp.on .spd{opacity:1}
.sp .spn{font-size:11px;color:var(--tx2);font-weight:500}
/* ---- reading list on new tab ---- */
.rlist{width:min(560px,86%);margin:18px auto 0;border:1px solid var(--line);border-radius:var(--r-lg);padding:10px 12px;background:var(--c1)}
.rl-cap{display:flex;align-items:center;gap:7px;font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);margin-bottom:6px}
.rl-row{display:flex;align-items:center;gap:10px;padding:5px 0;border-top:1px solid var(--line)}
.rl-t{font-size:12.5px;color:var(--tx);text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.rl-t:hover{color:var(--ac)}
.rl-u{font-size:10.5px;color:var(--tx3);flex:none}
/* ---- downloads ---- */
.dl-row{display:flex;align-items:center;gap:12px;padding:11px 14px;border-bottom:1px solid var(--line)}
.dl-ic{min-width:36px;height:24px;padding:0 7px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--c1);display:grid;place-items:center;color:var(--tx3);flex:none;font-size:9px;font-weight:650;letter-spacing:.06em;text-transform:uppercase}
.dl-mid{flex:1;min-width:0}
.dl-n{font-size:12.5px;color:var(--tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dl-row > div{min-width:0}
.dl-n.blk{color:var(--bad);text-decoration:line-through}
.dl-s{font-size:10.5px;color:var(--tx3);margin-top:2px}
.dl-bar{height:4px;border-radius:4px;background:var(--c3);margin-top:7px;overflow:hidden}
.dl-bar i{display:block;height:100%;background:var(--ac);border-radius:4px}
.dl-blk{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--bad);flex:none}
/* ---- nova mini ---- */
/* ---- ask nova extras ---- */
.ai-prev{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:var(--r);padding:9px 11px;background:var(--c1);font-size:10.5px;color:var(--tx3)}
.ai-pv{flex:1;display:flex;flex-direction:column;gap:5px}
.ai-maker{padding:10px 12px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:7px;flex:none}
.ai-maker input{background:var(--c2);border:1px solid var(--line);border-radius:var(--r);padding:7px 10px;outline:none;color:var(--tx);font-size:12px}
.ai-maker input:focus{border-color:var(--ac-line)}
/* ---- boost + translate ---- */
.trbar{position:sticky;top:10px;z-index:4;margin:10px auto 0;width:fit-content;display:flex;align-items:center;gap:8px;background:var(--ac-soft);border:1px solid var(--line2);border-radius:var(--r);padding:0 14px;font-size:11.5px;color:var(--tx2);box-shadow:0 10px 30px -10px color-mix(in srgb,var(--tx) 25%,transparent);height:32px;border-bottom:1px solid var(--ac-line);flex:none}
.trbar button{color:var(--ac);font-size:11.5px;margin-left:auto}
/* ---- per-site permissions ---- */
.permrow{display:flex;align-items:center;gap:9px;padding:5px 0;font-size:12px;color:var(--tx2)}
.permrow .seg button{font-size:10px;padding:3px 7px}
/* ---- tab groups · quiet segments ---- */
.tseg-d{width:6px;height:6px;border-radius:2px;background:var(--gc);flex:none}
/* ---- Ask Nova panel ---- */
.aiwrap{position:absolute;right:18px;bottom:18px;z-index:59;width:404px;max-width:calc(100% - 36px);height:min(628px,calc(100% - 96px));background:var(--c1);border:1px solid var(--line2);border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 36px 88px -28px color-mix(in srgb,var(--tx) 50%,transparent),0 6px 20px -8px color-mix(in srgb,var(--tx) 24%,transparent),0 0 0 1px rgba(0,0,0,.04);animation:aipop .22s var(--ease-out) both;transform-origin:bottom right}
@keyframes aipop{from{opacity:0;transform:translateY(18px) scale(.965)}to{opacity:1;transform:none}}
@keyframes slidein{from{transform:translateX(24px);opacity:0}to{transform:none;opacity:1}}
.ai-h{display:flex;align-items:center;gap:10px;height:54px;padding:0 10px 0 14px;border-bottom:1px solid var(--line);flex:none}
.ai-hemblem{width:27px;height:27px;border-radius:7px;display:grid;place-items:center;background:var(--ac-soft);border:1px solid var(--ac-line);flex:none}
.ai-htext{display:flex;flex-direction:column;line-height:1.18;min-width:0;margin-right:auto}
.ai-htitle{font-size:13px;font-weight:600;letter-spacing:-.01em}
.ai-hsub{font-size:10.5px;color:var(--tx3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ai-hbtn{width:28px;height:28px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none;transition:background var(--dur-2),color var(--dur-2)}
.ai-hbtn:hover{background:var(--c2);color:var(--tx2)}
.ai-menu{position:absolute;bottom:60px;left:12px;right:12px;background:var(--c2);border:1px solid var(--line2);border-radius:10px;padding:5px;box-shadow:0 18px 48px -14px color-mix(in srgb,var(--tx) 31%,transparent);animation:pop var(--dur-2) both;z-index:5;max-height:280px;overflow-y:auto}
/* ---- Ask Nova: threads, streaming, rich messages ---- */
.aiwrap.wide{width:648px;height:min(760px,calc(100% - 96px))}
.ai-hbtn.on{background:var(--ac-soft);color:var(--ac)}
.ai-gap{height:7px}
.ai-li{padding-left:14px;position:relative}
.ai-li::before{content:"·";position:absolute;left:4px;color:var(--tx3)}
.ai-code{font-family:var(--mono);font-size:11px;background:var(--c4);border:1px solid var(--line);border-radius:4px;padding:1px 5px}
.ai-pre{margin:8px 0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--c1)}
.ai-pre-h{display:flex;align-items:center;justify-content:space-between;padding:5px 8px 5px 10px;background:var(--c3);border-bottom:1px solid var(--line);font-size:10px;color:var(--tx3)}
.ai-pre-h button{display:flex;align-items:center;gap:4px;font-size:10px;color:var(--tx3);padding:2px 6px;border-radius:4px}
.ai-pre-h button:hover{background:var(--c4);color:var(--tx2)}
.ai-pre pre{margin:0;padding:10px;font-size:11px;line-height:1.6;overflow-x:auto;color:var(--tx2);white-space:pre}
.ai-caret{display:inline-block;width:6px;height:12px;background:var(--ac);vertical-align:-1px;margin-left:2px;animation:aicaret .9s steps(2) infinite}
@keyframes aicaret{0%,100%{opacity:1}50%{opacity:0}}
.ai-drawer{position:absolute;inset:54px 0 0;z-index:4;background:var(--c1);display:flex;flex-direction:column;animation:slidein var(--dur-3) var(--ease-out) both}
.ai-dh{display:flex;align-items:center;gap:7px;padding:10px 12px;border-bottom:1px solid var(--line);flex:none}
.ai-dh input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:12.5px}
.ai-dh button{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none}
.ai-dh button:hover{background:var(--c2)}
.ai-dlist{flex:1;overflow-y:auto;padding:8px}
.ai-dempty{padding:22px 12px;text-align:center;font-size:12px;color:var(--tx3);line-height:1.6}
.ai-th{display:flex;align-items:center;gap:2px;border-radius:7px;padding:2px 4px 2px 2px}
.ai-th:hover{background:var(--c2)}
.ai-th.on{background:var(--ac-soft)}
.ai-tht{flex:1;display:flex;align-items:center;gap:8px;text-align:left;padding:8px;min-width:0}
.ai-thn{flex:1;font-size:12.5px;color:var(--tx2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ai-th.on .ai-thn{color:var(--tx)}
.ai-thm{font-size:9.5px;color:var(--tx3);flex:none}
.ai-thb{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);opacity:0;flex:none}
.ai-th:hover .ai-thb{opacity:1}
.ai-thb:hover{background:var(--c3);color:var(--tx2)}
.ai-thr{flex:1;background:var(--c1);border:1px solid var(--ac-line);border-radius:7px;padding:6px 8px;color:var(--tx);font-size:12.5px;outline:none;min-width:0}
/* ---- shadcn chat primitives: scroller, message, bubble, attachment, marker ---- */
.msc-wrap{flex:1;position:relative;min-height:0}
.msc{height:100%;overflow-y:auto;padding:16px 14px 10px}
.scroll-fade{-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 22px),transparent 100%)}
.scroll-fade.at-end{-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 100%)}
.att-row.scroll-fade,.sugs.scroll-fade,.pi-atts.scroll-fade{-webkit-mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 16px),transparent 100%);mask-image:linear-gradient(to right,#000 0,#000 calc(100% - 16px),transparent 100%)}
.msc-jump{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--c3);border:1px solid var(--line2);color:var(--tx2);z-index:3;box-shadow:0 8px 20px -8px color-mix(in srgb,var(--tx) 40%,transparent);animation:pop var(--dur-2) both}
.msc-jump:hover{background:var(--c4);color:var(--tx)}
.shimmer{background:linear-gradient(90deg,var(--tx3) 0%,var(--tx) 45%,var(--tx3) 90%);background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:shim 1.9s linear infinite}
@keyframes shim{from{background-position:190% 0}to{background-position:-50% 0}}
.msg{display:flex;gap:9px;align-items:flex-start;margin-bottom:15px}
.msg.grouped{margin-top:-9px}
.msg.is-user{flex-direction:row-reverse}
.msg-av{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;flex:none;font-size:9.5px;font-weight:700;color:var(--tx3);background:var(--c3);border:1px solid var(--line);margin-top:1px}
.msg-av.is-assistant{color:var(--ac);background:var(--ac-soft);border-color:var(--ac-line)}
/* accent-on-tint needs a darker accent in light to clear 3:1 for non-text UI */
.nova.light .msg-av.is-assistant,.nova.light .msg-src-i .mono,.nova.light .cv-emblem{color:color-mix(in srgb,var(--ac) 76%,#000)}
.msg-av-sp{width:24px;flex:none}
.msg-body{min-width:0;max-width:87%;display:flex;flex-direction:column;gap:5px}
.msg.is-user .msg-body{align-items:flex-end}
.msg-h{display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--tx3);padding:0 2px}
.msg-who{font-weight:650;color:var(--tx2);letter-spacing:-.01em}
.msg-model{font-size:9px;padding:1px 5px;border-radius:4px;background:var(--c3);color:var(--tx3);border:1px solid var(--line)}
.msg-f{min-height:20px;padding:0 2px}
.bub{font-size:12.5px;line-height:1.62;padding:10px 13px;border-radius:14px;min-width:0;overflow-wrap:anywhere}
.bub.is-assistant{background:var(--c2);border:1px solid var(--line);color:var(--tx2);border-top-left-radius:5px}
.bub.is-user{background:var(--ac-soft);border:1px solid var(--ac-line);color:var(--tx);border-top-right-radius:5px}
.att-row{display:flex;gap:6px;overflow-x:auto;padding-bottom:1px}
.att{display:inline-flex;align-items:center;gap:7px;flex:none;max-width:190px;background:var(--c2);border:1px solid var(--line);border-radius:10px;padding:5px 7px}
.att-m{width:20px;height:20px;border-radius:7px;display:grid;place-items:center;background:var(--c4);color:var(--tx3);flex:none}
.att-t{display:flex;flex-direction:column;min-width:0;line-height:1.25}
.att-n{font-size:11px;color:var(--tx2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.att-meta{font-size:8.5px;color:var(--tx3)}
.att-x{width:16px;height:16px;border-radius:4px;display:grid;place-items:center;color:var(--tx3);flex:none}
.att-x:hover{background:var(--c4);color:var(--tx2)}
.mk{display:flex;align-items:center;gap:6px}
.mk.is-note{font-size:10px;color:var(--tx3)}
.mk.is-live{font-size:12.5px;font-weight:500;padding:2px 0}
.msg-acts{display:flex;align-items:center;gap:2px;opacity:0;transition:opacity var(--dur-2)}
.msg:hover .msg-acts,.msg:focus-within .msg-acts{opacity:1}
.msg-act{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;color:var(--tx3)}
.msg-act:hover{background:var(--c3);color:var(--tx2)}
.msg-act.good{color:var(--good)}
.msg-act.bad{color:var(--bad)}
.msg-src{display:flex;flex-direction:column;gap:5px;align-items:flex-start}
.msg-src-t{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--tx2);background:var(--c2);border:1px solid var(--line);border-radius:999px;padding:3px 9px}
.msg-src-t:hover{border-color:var(--line2);color:var(--tx)}
.msg-src-t .rot{transform:rotate(180deg)}
.msg-src-c{display:flex;flex-wrap:wrap;gap:5px}
.msg-src-i{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;color:var(--tx2);background:var(--c2);border:1px solid var(--line);border-radius:var(--r-sm);padding:3px 7px}
.msg-src-i:hover{border-color:var(--ac-line);color:var(--ac)}
.msg-src-i .mono{width:13px;height:13px;border-radius:4px;background:var(--ac-soft);color:var(--ac);display:grid;place-items:center;font-size:8.5px}
.sugs{display:flex;gap:6px;overflow-x:auto;padding:0 0 8px 33px}
.sug-chip{flex:none;font-size:11.5px;color:var(--tx2);background:var(--c2);border:1px solid var(--line);border-radius:999px;padding:5px 12px;white-space:nowrap}
.sug-chip:hover{border-color:var(--ac-line);color:var(--ac)}
.cv-empty{margin:auto 0;display:flex;flex-direction:column;align-items:center;text-align:center;gap:9px;padding:18px 6px}
.cv-emblem{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:var(--ac-soft);border:1px solid var(--ac-line)}
.cv-et{font-size:15px;font-weight:600;letter-spacing:-.02em}
.cv-es{font-size:12px;color:var(--tx3);line-height:1.6;max-width:284px}
.cv-esugs{display:flex;flex-direction:column;gap:7px;width:100%;margin-top:6px}
.cv-esug{display:flex;align-items:center;gap:9px;text-align:left;font-size:12px;color:var(--tx2);background:var(--c2);border:1px solid var(--line);border-radius:10px;padding:9px 11px}
.cv-esug:hover{background:var(--c3);border-color:var(--line2)}
.cv-esug .mono{color:var(--ac);flex:none}
.cv-esug span:last-child{color:var(--tx3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* ---- AI Elements: prompt input ---- */
.pi-wrap{position:relative;padding:10px 12px 12px;flex:none}
.pi{background:var(--c2);border:1px solid var(--line2);border-radius:14px;transition:border-color var(--dur-2),box-shadow var(--dur-2)}
.pi:focus-within{border-color:var(--ac-line);box-shadow:0 0 0 3px var(--ac-soft)}
.pi-body{padding:10px 12px 2px}
.pi-atts{display:flex;gap:6px;overflow-x:auto;padding-bottom:9px}
.pi-ta{width:100%;background:none;border:none;outline:none;color:var(--tx);font:inherit;font-size:13px;line-height:1.5;resize:none;max-height:132px;display:block;padding:0}
.pi-ta::placeholder{color:var(--tx3)}
.pi-bar{display:flex;align-items:center;gap:6px;padding:4px 8px 8px 9px}
.pi-tools{display:flex;align-items:center;gap:3px;min-width:0}
.pi-btn{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:999px;font-size:11px;color:var(--tx2);border:1px solid transparent;white-space:nowrap}
.pi-btn:hover{background:var(--c3);color:var(--tx)}
.pi-btn.on{color:var(--ac);background:var(--ac-soft);border-color:var(--ac-line)}
.pi-right{margin-left:auto;display:flex;align-items:center;gap:6px;flex:none}
.pi-meter{font-size:9.5px;color:var(--tx3);white-space:nowrap}
.pi-model{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border-radius:999px;font-size:11px;color:var(--tx2);border:1px solid var(--line);white-space:nowrap}
.pi-model:hover{color:var(--tx);border-color:var(--line2)}
.pi-send{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--ac);color:#fff;flex:none;transition:background var(--dur-2),opacity var(--dur-2)}
.pi-send:active{transform:scale(.93)}
.pi-send[disabled]{background:var(--c4);color:var(--tx3);cursor:default}
.pi-send.is-streaming{background:var(--c4);color:var(--tx)}
.pi-spin{width:13px;height:13px;border-radius:50%;border:2px solid color-mix(in srgb,#fff 35%,transparent);border-top-color:#fff;animation:pispin .7s linear infinite}
@keyframes pispin{to{transform:rotate(360deg)}}
.pi-wrap .ai-menu{bottom:calc(100% - 2px);left:12px;right:12px}
/* ---- Nova Shield panel ---- */
.pop.shp{padding-bottom:0;overflow:hidden}
.shp-hero{display:flex;align-items:center;gap:12px;padding:14px 16px 12px}
.shp-big{font-size:34px;font-weight:600;line-height:1;color:var(--ac);letter-spacing:-.03em}
.shp-blurb{font-size:11.5px;color:var(--tx3);line-height:1.5}
.shp-blurb b{color:var(--tx2);font-weight:600}
.shp-seg{display:flex;gap:3px;margin:0 14px;padding:3px;background:var(--c1);border:1px solid var(--line);border-radius:10px}
.shp-segb{flex:1;height:26px;border-radius:7px;font-size:11px;font-weight:550;color:var(--tx3)}
.shp-segb:hover{color:var(--tx2)}
.shp-segb.on{background:var(--c3);color:var(--tx);box-shadow:0 1px 2px color-mix(in srgb,var(--ink) 22%,transparent)}
.shp-desc{font-size:10.5px;color:var(--tx3);line-height:1.5;padding:8px 16px 10px}
.shp-tabs{display:flex;gap:14px;padding:0 16px;border-bottom:1px solid var(--line)}
.shp-tabs button{padding:7px 0 8px;font-size:11.5px;color:var(--tx3);border-bottom:1.5px solid transparent;margin-bottom:-1px;display:flex;align-items:center;gap:5px}
.shp-tabs button .mono{font-size:9.5px;background:var(--c3);border-radius:4px;padding:1px 4px}
.shp-tabs button:hover{color:var(--tx2)}
.shp-tabs button.on{color:var(--tx);border-bottom-color:var(--ac)}
.shp-list{max-height:196px;overflow-y:auto;padding:6px 8px}
.shp-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:7px}
.shp-row:hover{background:var(--c2)}
.shp-row.muted .shp-nm{color:var(--tx3)}
.shp-dot{width:6px;height:6px;border-radius:50%;flex:none;background:var(--tx3)}
.shp-dot[data-cat="ads"]{background:#f87171}
.shp-dot[data-cat="analytics"]{background:#fbbf24}
.shp-dot[data-cat="social"]{background:#60a5fa}
.shp-dot[data-cat="session"]{background:#c084fc}
.shp-dot[data-cat="tag"]{background:#34d399}
.shp-dot[data-cat="widget"]{background:#94a3b8}
.shp-nm{font-size:12px;color:var(--tx2);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.shp-cat{font-size:9.5px;color:var(--tx3);flex:none}
.shp-c{font-size:10.5px;color:var(--tx3);min-width:16px;text-align:right;flex:none}
.shp-conn{display:flex;align-items:flex-start;gap:9px;padding:8px}
.shp-conn > div{display:flex;flex-direction:column;gap:2px;min-width:0}
.shp-conn b{font-size:12px;color:var(--tx2);font-weight:550}
.shp-conn span{font-size:10.5px;color:var(--tx3);line-height:1.45}
.shp-foot{display:flex;align-items:center;justify-content:space-between;padding:9px 14px;border-top:1px solid var(--line);background:var(--c1);font-size:10.5px;color:var(--tx3)}
.shp-foot b{color:var(--tx2)}
.shp-foot button{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--tx2);padding:4px 8px;border-radius:7px}
.shp-foot button:hover{background:var(--c3);color:var(--tx)}
.shbadge{position:absolute;top:1px;right:0;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:color-mix(in srgb,var(--ac) 74%,#000);color:#fff;font-size:8px;line-height:14px;font-weight:700;display:flex;align-items:center;justify-content:center;font-family:var(--mono);pointer-events:none}
/* ---- password vault ---- */
.kdot{position:absolute;top:5px;right:5px;width:6px;height:6px;border-radius:50%;background:var(--good);pointer-events:none}
.vlock{display:flex;flex-direction:column;align-items:center;gap:9px;text-align:center;padding:44px 20px;background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg)}
.vlock-i{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:var(--ac-soft);border:1px solid var(--ac-line)}
.vlock-t{font-size:15px;font-weight:600;letter-spacing:-.02em}
.vlock-s{font-size:12px;color:var(--tx3);margin-bottom:6px}
.vhealth{background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);padding:13px 15px;margin-bottom:14px}
.vh-h{display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--tx2)}
.vh-h b{font-weight:600}
.vh-h button{margin-left:auto;font-size:11px;color:var(--ac);padding:3px 9px;border-radius:7px;border:1px solid var(--ac-line)}
.vh-h button:hover{background:var(--ac-soft)}
.vh-stats{display:flex;gap:20px;margin-top:11px}
.vh-stats div{display:flex;align-items:baseline;gap:6px;font-size:11px;color:var(--tx3)}
.vh-stats .mono{font-size:19px;font-weight:600}
.vbar{display:flex;align-items:center;gap:7px;margin-bottom:12px}
.vsearch{flex:1;display:flex;align-items:center;gap:7px;height:32px;padding:0 11px;background:var(--c2);border:1px solid var(--line);border-radius:7px}
.vsearch input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:12.5px}
.vgen{background:var(--c2);border:1px solid var(--line);border-radius:var(--r-lg);padding:13px;margin-bottom:13px;display:flex;flex-direction:column;gap:11px}
.vgen-out{background:var(--c1);border:1px solid var(--line);border-radius:7px;padding:11px 13px;font-size:13.5px;color:var(--tx);word-break:break-all;letter-spacing:.02em}
.vgen-ctl{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.vgen-ctl label{display:flex;align-items:center;gap:8px;font-size:11.5px;color:var(--tx3);flex:1;min-width:180px}
.vgen-ctl input[type=range]{flex:1;accent-color:var(--ac)}
.vgen-opts{display:flex;gap:5px}
.vgen-opts button{font-size:11px;font-family:var(--mono);color:var(--tx3);border:1px solid var(--line);border-radius:7px;padding:4px 9px}
.vgen-opts button.on{color:var(--ac);border-color:var(--ac-line);background:var(--ac-soft)}
.vgen-act{display:flex;gap:7px;justify-content:flex-end}
.pwm{display:flex;align-items:center;gap:9px;font-size:11px}
.pwm-bars{display:flex;gap:3px}
.pwm-bars i{width:26px;height:4px;border-radius:2px;background:var(--c4)}
.vlist{display:flex;flex-direction:column;gap:5px;margin-bottom:20px}
.vempty{padding:26px;text-align:center;font-size:12px;color:var(--tx3)}
.vrow-w{border:1px solid var(--line);border-radius:10px;background:var(--c2);overflow:hidden}
.vrow-w.open{border-color:var(--ac-line)}
.vrow{display:flex;align-items:center;gap:9px;width:100%;padding:10px 12px;text-align:left}
.vrow:hover{background:var(--c3)}
.v-site{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1;font-size:12.5px;color:var(--tx2)}
.v-user{font-size:10.5px;color:var(--tx3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vtag{display:inline-flex;align-items:center;gap:3px;font-size:9px;padding:2px 6px;border-radius:4px;background:var(--c4);color:var(--tx3);flex:none}
.vtag.pk{color:var(--ac);background:var(--ac-soft)}
.vtag.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 14%,transparent)}
.vtag.warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 15%,transparent)}
.v-used{font-size:9.5px;color:var(--tx3);flex:none}
.v-chev{color:var(--tx3);flex:none;transition:transform var(--dur-2)}
.v-chev.rot{transform:rotate(180deg)}
.vdet{padding:4px 12px 12px;display:flex;flex-direction:column;gap:9px;border-top:1px solid var(--line)}
.vf{display:flex;align-items:center;gap:7px;padding-top:9px}
.vf span{font-size:11px;color:var(--tx3);width:74px;flex:none}
.vf input{flex:1;background:var(--c1);border:1px solid var(--line);border-radius:7px;padding:7px 10px;color:var(--tx);font-size:12.5px;outline:none;min-width:0}
.vf input:focus{border-color:var(--ac-line)}
.vf button{width:26px;height:26px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none}
.vf button:hover{background:var(--c4);color:var(--tx2)}
.vwarn{display:flex;gap:9px;align-items:flex-start;background:color-mix(in srgb,var(--bad) 10%,transparent);border:1px solid color-mix(in srgb,var(--bad) 30%,transparent);border-radius:7px;padding:9px 11px;color:var(--bad)}
.vwarn div{display:flex;flex-direction:column;gap:2px}
.vwarn b{font-size:11.5px}
.vwarn span{font-size:10.5px;color:var(--tx3)}
.vdet-f{display:flex;align-items:center;gap:9px}
.v-totp{font-size:11px;color:var(--tx3);display:inline-flex;align-items:center;gap:6px}
.v-totp i{width:22px;height:3px;border-radius:2px;background:linear-gradient(90deg,var(--ac) 60%,var(--c4) 60%)}
.vdel{margin-left:auto;display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--tx3);padding:4px 9px;border-radius:7px}
.vdel:hover{color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,transparent)}
.vpop-lock{display:flex;flex-direction:column;align-items:center;gap:9px;padding:22px 16px;font-size:12px;color:var(--tx3)}
.vpop-none{padding:16px;text-align:center;font-size:11.5px;color:var(--tx3)}
.vpop-row{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:7px}
.vpop-row:hover{background:var(--c2)}
.vpop-u{display:flex;flex-direction:column;gap:1px;flex:1;min-width:0;font-size:12px;color:var(--tx2)}
.vpop-u span{font-size:10px;color:var(--tx3)}
.vpop-fill{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--ac);border:1px solid var(--ac-line);border-radius:7px;padding:4px 9px;flex:none}
.vpop-fill:hover{background:var(--ac-soft)}
.agt-tabs{display:flex;gap:4px;padding:0 0 14px;flex-wrap:wrap}
.agt-tab{display:flex;align-items:center;gap:7px;height:32px;padding:0 13px;border:1px solid var(--line);border-radius:var(--r-sm);font-size:12.5px;color:var(--tx3);background:var(--c2)}
.agt-tab:hover{color:var(--tx2);border-color:var(--line2)}
.agt-tab.on{background:var(--ac-soft);border-color:var(--ac-line);color:var(--ac)}
.agt-body{padding-bottom:40px}
/* ---- agent activity log ---- */
.agl-fil{display:flex;gap:6px;margin-bottom:12px}
.agl-f{display:flex;align-items:center;gap:6px;height:28px;padding:0 11px;border:1px solid var(--line);border-radius:7px;font-size:11.5px;color:var(--tx3)}
.agl-f:hover{color:var(--tx2);border-color:var(--line2)}
.agl-f.on{background:var(--ac-soft);border-color:var(--ac-line);color:var(--ac)}
.agl-f b{font-size:9.5px;background:var(--c3);border-radius:4px;padding:1px 5px;color:var(--tx2)}
.agl-f.on b{background:var(--ac);color:#fff}
.agl-list{display:flex;flex-direction:column;gap:6px}
.agl-row{border:1px solid var(--line);border-radius:10px;background:var(--c2);overflow:hidden}
.agl-row.open{border-color:var(--line2)}
.agl-head{display:flex;align-items:center;gap:10px;width:100%;padding:11px 13px;text-align:left}
.agl-head:hover{background:var(--c1)}
.agl-dot{width:7px;height:7px;border-radius:50%;flex:none}
.agl-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.agl-main b{font-size:12.5px;font-weight:550;color:var(--tx)}
.agl-main .mono{font-size:10px;color:var(--tx3)}
.agl-st{font-size:10.5px;font-weight:550;flex:none}
.agl-t{font-size:10px;color:var(--tx3);flex:none;min-width:56px;text-align:right}
.agl-body{padding:0 13px 13px 30px;border-top:1px solid var(--line);padding-top:11px}
.agl-body p{font-size:12px;color:var(--tx2);line-height:1.6;margin:0 0 9px}
.agl-diff{display:flex;flex-direction:column;gap:5px;margin-bottom:10px}
.agl-d{display:flex;align-items:center;gap:8px;padding:7px 10px;background:var(--c1);border:1px solid var(--line);border-radius:7px}
.agl-dk{flex:1;font-size:11.5px;color:var(--tx2)}
.agl-da{font-size:10.5px;color:var(--tx3);text-decoration:line-through}
.agl-db{font-size:10.5px;color:var(--good)}
.agl-empty{padding:26px;text-align:center;font-size:12px;color:var(--tx3);border:1px dashed var(--line);border-radius:10px}
/* ---- agent capabilities ---- */
.acap-post{display:flex;gap:11px;align-items:flex-start;padding:13px 15px;background:var(--c2);border:1px solid var(--line);border-radius:10px;margin-bottom:14px}
.acap-post > div{display:flex;flex-direction:column;gap:3px}
.acap-post b{font-size:12.5px;font-weight:600;color:var(--tx)}
.acap-post span{font-size:11.5px;color:var(--tx3);line-height:1.5}
.acap-list{display:flex;flex-direction:column;gap:2px}
.acap-row{display:flex;align-items:center;gap:12px;padding:10px 13px;background:var(--c2);border:1px solid var(--line);border-radius:10px}
.acap-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.acap-t b{font-size:12.5px;font-weight:550;color:var(--tx)}
.acap-t span{font-size:11px;color:var(--tx3)}
.acap-seg{display:flex;gap:2px;padding:2px;background:var(--c1);border:1px solid var(--line);border-radius:7px;flex:none}
.acap-seg button{font-size:10.5px;padding:4px 10px;border-radius:7px;color:var(--tx3)}
.acap-seg button:hover{color:var(--tx2)}
.acap-seg button.on{background:var(--c3);color:var(--tx)}
.acap-seg button.on.allow{background:var(--good);color:#06210f}
.acap-seg button.on.never{background:var(--bad);color:#fff}
/* ---- watched pages ---- */
.wch-list{display:flex;flex-direction:column;gap:6px}
.wch{display:flex;align-items:center;gap:11px;padding:11px 13px;background:var(--c2);border:1px solid var(--line);border-radius:10px}
.wch.hit{border-color:var(--ac-line)}
.wch-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.wch-t b{font-size:12.5px;font-weight:550;display:flex;align-items:center;gap:7px}
.wch-badge{font-size:9px;background:var(--ac);color:#fff;border-radius:4px;padding:1px 6px;font-weight:600}
.wch-t .mono{font-size:10px;color:var(--tx3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wch-m{display:flex;flex-direction:column;gap:1px;text-align:right;font-size:10px;color:var(--tx2);flex:none}
.wch-m i{font-style:normal;color:var(--tx3);font-size:9.5px}
.wch-x{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none}
.wch-x:hover{background:var(--c4);color:var(--bad)}
/* ---- approval queue ---- */
.apqbadge{position:absolute;top:1px;right:0;min-width:14px;height:14px;padding:0 3px;border-radius:7px;background:var(--warn);color:#1a1206;font-size:8px;line-height:14px;font-weight:700;display:flex;align-items:center;justify-content:center;font-family:var(--mono);pointer-events:none}
.apq-list{max-height:330px;overflow-y:auto;padding:6px}
.apq-it{padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:var(--c1);margin-bottom:6px}
.apq-top{display:flex;align-items:center;gap:8px}
.apq-top b{flex:1;font-size:12.5px;font-weight:600;color:var(--tx)}
.apq-cap{font-size:9.5px;color:var(--warn);background:var(--c3);border-radius:4px;padding:2px 6px;flex:none}
.apq-meta{font-size:10px;color:var(--tx3);margin-top:2px}
.apq-d{font-size:11.5px;color:var(--tx2);line-height:1.55;margin:7px 0 8px}
.apq-diff{display:flex;align-items:center;gap:7px;font-size:10.5px;padding:6px 9px;background:var(--c2);border-radius:7px;margin-bottom:8px}
.apq-diff span{flex:1;color:var(--tx3)}
.apq-diff i{font-style:normal;color:var(--tx3);text-decoration:line-through}
.apq-diff b{color:var(--good)}
.apq-act{display:flex;gap:7px;justify-content:flex-end}
.apq-no,.apq-yes{display:flex;align-items:center;gap:5px;height:28px;padding:0 12px;border-radius:7px;font-size:11.5px;font-weight:550}
.apq-no{border:1px solid var(--line2);color:var(--tx2)}
.apq-no:hover{border-color:var(--bad);color:var(--bad)}
.apq-yes{background:var(--ac);color:#fff}
.apq-yes:hover{filter:brightness(1.08)}
.apq-empty{padding:24px 16px;text-align:center;font-size:11.5px;color:var(--tx3);line-height:1.6}
.apq-foot{padding:6px;border-top:1px solid var(--line)}
/* ---- find in page ---- */
.findbar{position:absolute;top:10px;right:14px;z-index:36;display:flex;align-items:center;gap:7px;height:34px;padding:0 8px 0 11px;background:var(--c2);border:1px solid var(--line2);border-radius:10px;box-shadow:var(--sh-2);animation:pop var(--dur-2) var(--ease-out) both}
.findbar input{width:190px;background:none;border:none;outline:none;color:var(--tx);font-size:12.5px}
.fb-n{font-size:10.5px;color:var(--tx3);min-width:34px;text-align:right}
.findbar button{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:var(--tx3)}
.findbar button:hover{background:var(--c3);color:var(--tx2)}
mark.fx{background:color-mix(in srgb,var(--warn) 42%,transparent);color:inherit;border-radius:2px}
mark.fx.on{background:var(--ac);color:#fff}
/* ---- link hints ---- */
.hintlayer{position:absolute;inset:0;z-index:38;pointer-events:none}
.hint{position:absolute;transform:translate(-3px,-9px);background:var(--warn);color:#1a1206;font-size:10px;font-weight:700;border-radius:4px;padding:1px 4px;box-shadow:0 2px 6px rgba(0,0,0,.4);letter-spacing:.04em}
.hint b.done{opacity:.4}
/* ---- tab search ---- */
.tabsrch{width:min(620px,84vw);background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);box-shadow:var(--sh-3);overflow:hidden;animation:pop var(--dur-2) var(--ease-out) both}
.ts-in{display:flex;align-items:center;gap:10px;padding:13px 15px;border-bottom:1px solid var(--line)}
.ts-in input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:14px}
.ts-c{font-size:10.5px;color:var(--tx3)}
.ts-list{max-height:330px;overflow-y:auto;padding:6px}
.ts-row{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border-radius:7px;text-align:left}
.ts-row.sel{background:var(--c3)}
.ts-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:12.5px;color:var(--tx2)}
.ts-t .mono{font-size:10px;color:var(--tx3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ts-sp{font-size:9.5px;color:var(--ac);background:var(--ac-soft);border:1px solid var(--ac-line);border-radius:4px;padding:2px 6px;flex:none}
.ts-empty{padding:26px;text-align:center;font-size:12px;color:var(--tx3)}
.ts-foot{padding:8px 14px;border-top:1px solid var(--line);font-size:10.5px;color:var(--tx3);background:var(--c1)}
.ts-foot b{font-size:9.5px;background:var(--c3);border-radius:4px;padding:1px 4px;color:var(--tx2)}
/* ---- side panel: reading list + notes ---- */
.sidep{position:absolute;top:0;right:0;bottom:0;width:296px;z-index:30;background:var(--c1);border-left:1px solid var(--line);display:flex;flex-direction:column;animation:slidein var(--dur-2) var(--ease-out) both}
@keyframes slidein{from{transform:translateX(14px);opacity:0}to{transform:none;opacity:1}}
.sidep-h{display:flex;align-items:center;gap:9px;padding:12px 13px;border-bottom:1px solid var(--line)}
.sidep-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;font-size:12.5px;font-weight:550;color:var(--tx)}
.sidep-t span{font-size:10px;color:var(--tx3);font-weight:400}
.sidep-h button{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:var(--tx3)}
.sidep-h button:hover{background:var(--c3);color:var(--tx2)}
.sidep-s{display:flex;align-items:center;gap:7px;margin:10px 12px 6px;padding:0 9px;height:28px;background:var(--c2);border:1px solid var(--line);border-radius:7px}
.sidep-s input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:11.5px}
.sidep-b{flex:1;overflow-y:auto;padding:4px 8px 12px}
.sidep-e{padding:24px 14px;text-align:center;font-size:11.5px;color:var(--tx3);line-height:1.6}
.sidep-f{padding:8px 13px;border-top:1px solid var(--line);font-size:10px;color:var(--tx3)}
.rdl-row{display:flex;align-items:flex-start;gap:7px;padding:7px 6px;border-radius:7px}
.rdl-row:hover{background:var(--c2)}
.rdl-row.read .rdl-t{color:var(--tx3);text-decoration:line-through}
.rdl-chk{width:19px;height:19px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none;margin-top:1px}
.rdl-chk:hover{background:var(--c3);color:var(--ac)}
.rdl-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;text-align:left}
.rdl-t{font-size:12px;color:var(--tx2);line-height:1.35}
.rdl-m{font-size:9.5px;color:var(--tx3)}
.rdl-x{width:19px;height:19px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none;opacity:0}
.rdl-row:hover .rdl-x{opacity:1}
.rdl-x:hover{background:var(--c4);color:var(--bad)}
.npad{flex:1;margin:10px 12px;background:var(--c2);border:1px solid var(--line);border-radius:10px;padding:11px 12px;color:var(--tx);font-size:12.5px;line-height:1.65;outline:none;resize:none;font-family:inherit}
.npad:focus{border-color:var(--ac-line)}
/* ---- task manager ---- */
.taskm{width:min(600px,86vw);background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);box-shadow:var(--sh-3);overflow:hidden;animation:pop var(--dur-2) var(--ease-out) both}
.tk-h,.cap-h,.fo-h{display:flex;align-items:center;gap:9px;padding:13px 15px;border-bottom:1px solid var(--line);font-size:13px;font-weight:600}
.tk-h > div,.cap-h > div,.fo-h > div{flex:1;display:flex;flex-direction:column;gap:1px}
.tk-h span,.cap-h span,.fo-h span{font-size:10px;color:var(--tx3);font-weight:400}
.tk-h button,.cap-h button,.fo-h button{width:24px;height:24px;border-radius:7px;display:grid;place-items:center;color:var(--tx3)}
.tk-h button:hover,.cap-h button:hover,.fo-h button:hover{background:var(--c3);color:var(--tx2)}
.tk-dup{display:flex;align-items:center;gap:8px;margin:10px 12px 0;padding:8px 11px;background:var(--ac-soft);border:1px solid var(--ac-line);border-radius:7px;font-size:11.5px;color:var(--tx2)}
.tk-dup span{flex:1}
.tk-dup button{font-size:11px;color:var(--ac);border:1px solid var(--ac-line);border-radius:7px;padding:3px 10px}
.tk-dup button:hover{background:var(--ac-soft)}
.tk-rows{max-height:320px;overflow-y:auto;padding:8px}
.tk-r{display:flex;align-items:center;gap:9px;padding:7px 9px;border-radius:7px}
.tk-r:hover{background:var(--c1)}
.tk-r.zzz{opacity:.55}
.tk-t{flex:1;min-width:0;font-size:12px;color:var(--tx2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tk-bar{width:76px;height:4px;border-radius:2px;background:var(--c4);overflow:hidden;flex:none}
.tk-bar i{display:block;height:100%;background:var(--ac);border-radius:2px}
.tk-v{font-size:10.5px;color:var(--tx2);min-width:52px;text-align:right;flex:none}
.tk-v.dim{color:var(--tx3);min-width:38px}
.tk-a{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;color:var(--tx3);flex:none}
.tk-a:hover{background:var(--c4);color:var(--tx)}
.tk-f{padding:9px 15px;border-top:1px solid var(--line);font-size:10.5px;color:var(--tx3);background:var(--c1)}
/* ---- capture ---- */
.capt,.focus{width:min(460px,88vw);background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);box-shadow:var(--sh-3);overflow:hidden;animation:pop var(--dur-2) var(--ease-out) both}
.cap-modes{display:flex;gap:7px;padding:13px 14px 10px}
.cap-m{flex:1;display:flex;flex-direction:column;gap:3px;align-items:flex-start;text-align:left;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:var(--c1)}
.cap-m b{font-size:11.5px;color:var(--tx2)}
.cap-m span{font-size:9.5px;color:var(--tx3);line-height:1.4}
.cap-m.on{border-color:var(--ac-line);background:var(--ac-soft)}
.cap-m.on b{color:var(--ac)}
.cap-prev{padding:0 14px 12px}
.cap-frame{height:104px;border:1px dashed var(--line2);border-radius:10px;display:grid;place-items:center;background:var(--c1);color:var(--tx3);font-size:10.5px}
.cap-act{display:flex;gap:7px;justify-content:flex-end;padding:11px 14px;border-top:1px solid var(--line);background:var(--c1)}
/* ---- focus ---- */
.fo-time{font-size:44px;font-weight:600;text-align:center;padding:20px 0 4px;letter-spacing:-.03em}
.fo-goal{text-align:center;font-size:12.5px;color:var(--tx2);padding-bottom:14px}
.fo-ring{height:4px;margin:0 16px;border-radius:2px;background:var(--c4);overflow:hidden}
.fo-ring i{display:block;height:100%;background:var(--ac);transition:width 1s linear}
.fo-blocked{text-align:center;font-size:10.5px;color:var(--tx3);padding:12px 0 4px}
.fo-in{width:calc(100% - 28px);margin:14px;background:var(--c1);border:1px solid var(--line);border-radius:7px;padding:9px 11px;color:var(--tx);font-size:12.5px;outline:none}
.fo-in:focus{border-color:var(--ac-line)}
.fo-mins{display:flex;gap:7px;padding:0 14px 12px}
.fo-mins button{flex:1;height:30px;border:1px solid var(--line);border-radius:7px;font-size:11.5px;color:var(--tx3);font-family:var(--mono)}
.fo-mins button.on{border-color:var(--ac-line);background:var(--ac-soft);color:var(--ac)}
.fo-list{padding:0 14px 6px}
.fo-lt{font-size:10px;color:var(--tx3);margin-bottom:6px}
.fo-chip{display:inline-block;font-size:10px;color:var(--tx3);background:var(--c1);border:1px solid var(--line);border-radius:7px;padding:3px 7px;margin:0 5px 5px 0}
/* ---- site controls ---- */
.sc-zoom{display:flex;align-items:center;gap:8px;padding:11px 15px;border-bottom:1px solid var(--line);font-size:12px;color:var(--tx2)}
.sc-zoom > span{flex:1}
.sc-zoom button{width:24px;height:24px;border-radius:7px;background:var(--c3);color:var(--tx2);display:grid;place-items:center;font-size:14px}
.sc-zoom button:hover{background:var(--c4)}
.sc-zoom b{min-width:40px;text-align:center;font-size:11.5px}
.sc-reset{width:auto!important;padding:0 9px;font-size:10.5px!important}
.sc-list{padding:8px 10px}
.sc-row{display:flex;align-items:center;gap:8px;padding:6px 5px;font-size:12px;color:var(--tx2)}
.sc-row > span{flex:1}
.sc-seg{display:flex;gap:2px;padding:2px;background:var(--c1);border:1px solid var(--line);border-radius:7px}
.sc-seg button{font-size:10px;padding:3px 7px;border-radius:7px;color:var(--tx3)}
.sc-seg button.on{background:var(--c3);color:var(--tx)}
/* ---- workspace export + schedules ---- */
.wsjson{background:var(--c1);border:1px solid var(--line);border-radius:10px;padding:13px 15px;font-size:11px;line-height:1.6;color:var(--tx2);max-height:300px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.ws-act{display:flex;align-items:center;gap:8px;justify-content:flex-end;margin-top:10px}
.ws-act .mono{margin-right:auto;font-size:10.5px;color:var(--tx3)}
.wsdrop{display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;padding:26px 20px;border:1px dashed var(--line2);border-radius:10px;background:var(--c2);width:100%}
.wsdrop:hover{border-color:var(--ac-line);background:var(--ac-soft)}
.wsdrop b{font-size:12.5px;color:var(--tx2)}
.wsdrop span{font-size:11px;color:var(--tx3);max-width:380px;line-height:1.5}
.wsdrop.small{flex-direction:row;padding:12px;gap:8px;margin-top:9px}
.schl{display:flex;flex-direction:column;gap:8px}
.sch{background:var(--c2);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.sch.off{opacity:.6}
.sch-top{display:flex;align-items:center;gap:9px}
.sch-top b{font-size:12.5px;font-weight:600}
.sch-when{flex:1;font-size:10.5px;color:var(--ac)}
.sch-task{font-size:11.5px;color:var(--tx3);margin:5px 0 8px;line-height:1.5}
.sch-foot{display:flex;align-items:center;gap:6px;font-size:10px;color:var(--tx3)}
.sch-foot button{margin-left:auto;font-size:10.5px;color:var(--tx2);border:1px solid var(--line);border-radius:7px;padding:3px 9px;font-family:var(--sans)}
.sch-foot button:hover{border-color:var(--ac-line);color:var(--ac)}
/* ---- highlight to ask ---- */
.wp-real{font-size:14.5px;line-height:1.75;color:var(--tx2);margin:0 0 22px;user-select:text;cursor:text;margin-bottom:26px}
.wp.light .wp-real{color:#3c3c44}
.askpill{position:absolute;z-index:62;transform:translateX(-50%);display:flex;align-items:center;gap:6px;background:var(--c2);border:1px solid var(--ac-line);border-radius:var(--r);padding:5px 11px;font-size:11.5px;color:var(--ac);box-shadow:0 14px 36px -10px color-mix(in srgb,var(--tx) 31%,transparent);animation:pop var(--dur-2) both}
.askpill:hover{background:var(--ac-soft)}
.dock{height:340px;flex:none;background:var(--c1);border-top:1px solid var(--line2);display:flex;flex-direction:column;animation:rise var(--dur-3) var(--ease-out) both;transition:height var(--dur-3) var(--ease-out)}
.dock.tall{height:500px}
.dock-h{display:flex;align-items:center;gap:1px;padding:5px 10px;border-bottom:1px solid var(--line);flex:none}
.dtab{display:flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:var(--r);font-size:11.5px;color:var(--tx3);font-family:var(--sans)}
.dtab:hover{background:var(--c2);color:var(--tx2)}
.dtab.on{background:var(--c3);color:var(--tx)}
.dt-split{flex:1;display:flex;min-height:0}
.dt-3col{flex:1;display:flex;min-height:0}
.dt-main{flex:1.6;min-width:0;display:flex;flex-direction:column;overflow-y:auto}
.dt-side{flex:1;max-width:290px;border-left:1px solid var(--line);padding:10px 14px;overflow-y:auto;font-size:11.5px}
.dt-col{flex:1;display:flex;flex-direction:column;min-height:0}
.dt-cap{font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);padding:6px 0}
.dt-dim{color:var(--tx3);font-size:11px}
.dt-sel{margin-left:auto;background:var(--c2);border:1px solid var(--line);border-radius:var(--r);color:var(--tx2);font-size:11px;padding:3px 7px;outline:none}
.kvrow{display:flex;justify-content:space-between;padding:4px 0;color:var(--tx3);font-size:11.5px;border-bottom:1px solid var(--line)}
.kvrow b{color:var(--tx2);font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%}
/* elements */
.el-tree{padding:8px 4px;font-family:var(--mono);font-size:11.5px;line-height:1.9}
.el-row{white-space:nowrap;border-radius:var(--r-sm);padding-right:8px;cursor:default}
.el-row:hover{background:var(--c2)}
.el-row.on{background:var(--ac-soft)}
.el-t{color:var(--ac)}
.el-b{color:var(--tx3)}
.el-a{color:#c792ea}
.el-v{color:#7ee2a8}
.el-x{color:var(--tx2)}
.st-blk{font-family:var(--mono);font-size:11px;border:1px solid var(--line);border-radius:var(--r);padding:9px 11px;margin-bottom:8px;position:relative}
.st-sel{color:#c792ea}
.st-p{padding:2px 0 2px 14px;color:var(--tx2);display:flex;gap:6px;align-items:center}
.st-p b{color:#7ee2a8;font-weight:400}
.st-p input{accent-color:var(--ac);width:11px;height:11px}
.st-src{position:absolute;top:9px;right:11px;color:var(--tx3);font-size:10px}
.bm{border:1px dashed var(--line2);border-radius:var(--r-sm);padding:14px;position:relative;text-align:center;font-family:var(--mono);font-size:10px;color:var(--tx3)}
.bm .bm-l{position:absolute;top:2px;left:50%;transform:translateX(-50%)}
.bm.m{background:rgba(255,184,107,.05)}
.bm.b{background:rgba(122,167,255,.06);margin-top:8px}
.bm.p{background:rgba(126,226,168,.05);margin-top:8px}
.bm.c{background:var(--c3);margin-top:8px;padding:10px;color:var(--tx);border-radius:var(--r-sm);border:none}
/* console */
.con-bar{display:flex;gap:5px;align-items:center;padding:7px 12px;border-bottom:1px solid var(--line);flex:none}
.chip{height:22px;padding:0 10px;border-radius:var(--r);background:var(--c2);border:1px solid var(--line);color:var(--tx3);font-size:11px;font-weight:500;transition:all var(--dur-2);display:flex;align-items:center}
.chip:hover{color:var(--tx);background:var(--c2)}
.chip.on{background:var(--c3);border-color:var(--ac-line);color:var(--tx)}
.con-list{flex:1;overflow-y:auto;padding:4px 0;font-family:var(--mono);font-size:11.5px}
.con-row{display:flex;justify-content:space-between;gap:14px;padding:4px 14px;border-bottom:1px solid var(--line)}
.con-row.warn .con-m{color:#ffb86b}
.con-row.error .con-m{color:#ff6b6b}
.con-row.info .con-m{color:var(--tx2)}
.con-row.log .con-m{color:var(--tx2)}
.con-row.echo .con-m{color:var(--tx3)}
.con-row.result .con-m{color:var(--ac)}
.con-s{color:var(--tx3);font-size:10.5px;flex:none}
.con-in{display:flex;gap:9px;align-items:center;padding:8px 14px;border-top:1px solid var(--line);flex:none}
.con-in input{flex:1;background:none;border:none;outline:none;color:var(--tx);font-size:12px;font-family:var(--mono)}
/* network */
.net-hd{display:grid;grid-template-columns:1.4fr 60px 70px 60px 1.4fr;gap:8px;padding:6px 14px;font-size:10px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--tx3);border-bottom:1px solid var(--line)}
.net-list{flex:1;overflow-y:auto}
.net-row{display:grid;grid-template-columns:1.4fr 60px 70px 60px 1.4fr;gap:8px;padding:5px 14px;font-size:11px;border-bottom:1px solid var(--line);align-items:center;cursor:default}
.net-row:hover{background:var(--c2)}
.net-row.on{background:var(--ac-soft)}
.net-row.blk .n{color:#ff6b6b;text-decoration:line-through}
.net-row .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--tx2)}
.net-row .s.bad{color:#ff6b6b}
.net-row .s.dim,.net-row .z,.net-row .t{color:var(--tx3)}
.wf{position:relative;height:8px;background:var(--c2);border-radius:4px;overflow:hidden}
.wf i{position:absolute;top:1px;bottom:1px;border-radius:4px}
.net-sum{padding:7px 14px;border-top:1px solid var(--line);flex:none}
.tmrow{display:flex;align-items:center;gap:8px;padding:3px 0;color:var(--tx3);font-size:11px}
.tmrow i{height:6px;border-radius:4px;background:var(--ac);opacity:.7}
.tmrow b{margin-left:auto;color:var(--tx2);font-weight:400}
/* sources */
.src-tree{width:150px;flex:none;border-right:1px solid var(--line);padding:8px 10px;overflow-y:auto}
.src-f{padding:3px 7px;border-radius:var(--r-sm);font-size:11px;color:var(--tx3);white-space:pre;cursor:default}
.src-f:hover{background:var(--c2)}
.src-f.on{background:var(--c3);color:var(--tx)}
.src-code{flex:1.7;min-width:0;overflow:auto;font-size:11.5px;line-height:1.8;padding:8px 0}
.src-ln{display:flex;gap:12px;padding:0 12px;white-space:pre}
.src-ln.cur{background:var(--ac-soft)}
.src-n{width:30px;flex:none;text-align:right;color:var(--tx3);position:relative}
.bp{position:absolute;left:-2px;top:5px;width:8px;height:8px;border-radius:50%;background:#ff6b6b;display:block}
.src-t{color:var(--tx2)}
.src-paused{margin-left:auto;font-size:10px;color:var(--ac);border:1px solid var(--ac-line);border-radius:var(--r-sm);padding:0 6px;align-self:center}
.stk{padding:3px 7px;border-radius:var(--r-sm);font-size:10.5px;color:var(--tx3)}
.stk.on{background:var(--ac-soft);color:var(--tx)}
/* performance */
.fps{display:flex;align-items:flex-end;gap:2px;height:44px}
.fps i{flex:1;background:var(--good);opacity:.55;border-radius:2px 2px 0 0}
.flame{display:flex;flex-direction:column;gap:3px}
.fl-row{position:relative;height:20px}
.fl-row i{position:absolute;top:0;bottom:0;border-radius:4px;font-size:9px;font-family:var(--mono);color:rgba(0,0,20,.75);padding:3px 6px;overflow:hidden;white-space:nowrap}
.perf-leg{display:flex;gap:16px;font-size:11px;color:var(--tx3)}
.perf-leg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
.perf-leg b{color:var(--tx2);font-weight:500}
.vitrow{display:flex;gap:8px}
.vit{display:flex;align-items:center;gap:7px;border:1px solid var(--line);border-radius:var(--r);padding:6px 10px;font-size:11px}
.vit .k{color:var(--tx3)}
.vit .v{color:var(--tx)}
/* storage */
.st-row{display:grid;grid-template-columns:1fr 1.6fr;gap:8px;padding:6px 14px;font-size:11px;border-bottom:1px solid var(--line);color:var(--tx2)}
/* lighthouse */
.lh-rings{display:flex;gap:26px;padding:6px 0 12px}
.lh{display:flex;flex-direction:column;align-items:center;gap:6px;font-size:11px;color:var(--tx2)}
.lh-row{display:flex;align-items:center;gap:9px;padding:6px 0;font-size:12px;color:var(--tx2);border-bottom:1px solid var(--line)}
.sec-big{display:flex;align-items:center;gap:9px;font-size:13px;padding-bottom:10px}



.scveil{position:fixed;inset:0;z-index:85;background:color-mix(in srgb,var(--tx) 32%,transparent);backdrop-filter:blur(6px);display:grid;place-items:center;padding:24px;animation:fade var(--dur-2) both}
.sc{width:min(720px,94vw);max-height:82vh;overflow-y:auto;background:var(--c2);border:1px solid var(--line2);border-radius:var(--r-lg);box-shadow:0 40px 100px -20px color-mix(in srgb,var(--tx) 45%,transparent);animation:pop var(--dur-3) var(--ease-out) both}
.sc-h{display:flex;align-items:center;gap:11px;padding:19px 24px;border-bottom:1px solid var(--line)}
.sc-h .t{font-size:16px;font-weight:600}
.sc-grid{display:grid;grid-template-columns:1fr 1fr;gap:2px 44px;padding:16px 24px 24px}
.sc-grp{margin-top:14px}
.sc-grp .g{font-size:10px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx3);margin-bottom:6px}
.scrow{display:flex;align-items:center;justify-content:space-between;gap:16px;height:33px;font-size:13px;color:var(--tx2)}
.keys{display:flex;gap:4px;flex:none}
.keys span{font-family:var(--mono);font-size:11px;color:var(--tx);background:var(--c1);border:1px solid var(--line2);border-radius:var(--r-sm);min-width:22px;height:22px;padding:0 6px;display:grid;place-items:center}

/* Asteria 05: reduced motion keeps causality — it drops vestibular movement, not the cross-fade that explains what changed */
@media (prefers-reduced-motion:reduce){
.nova.nova *{animation-duration:.01ms!important;animation-iteration-count:1!important;scroll-behavior:auto!important;transition-property:opacity,background-color,border-color,color,box-shadow!important;transition-duration:80ms!important}
.nova [class*="pop"],.nova .ovl>*,.nova .taskm,.nova .capt,.nova .focus,.nova .tabsrch,.nova .findbar,.nova .sidep{animation:none!important;transform:none!important}
}

`;
