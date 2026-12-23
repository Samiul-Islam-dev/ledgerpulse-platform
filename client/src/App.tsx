import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArrowDownToLine, ArrowUpRight, Bell, Check, ChevronRight, CircleAlert, Clock3, Code2, Database, ExternalLink, FileClock, Gauge, Layers3, Menu, Play, Plus, Radio, RefreshCw, Send, ShieldAlert, Webhook, X } from "lucide-react";
import { io } from "socket.io-client";
import { api } from "./api";
import type { AuditRow, Endpoint, EventRow } from "./types";

type Overview = { events:number; deliveries:number; endpoints:number; dlq:number; delivered:number; failed:number; successRate:number };
const fmt = (value?: string) => value ? new Date(value).toLocaleString([], { month:"short", day:"numeric", hour:"2-digit", minute:"2-digit" }) : "—";
const short = (id:string) => id ? `${id.slice(0,7)}…${id.slice(-4)}` : "—";
function Badge({ status }: { status:string }) { return <span className={`badge ${status}`}>{status.replace("_"," ")}</span>; }

export default function App() {
  const [overview,setOverview] = useState<Overview>({events:0,deliveries:0,endpoints:0,dlq:0,delivered:0,failed:0,successRate:100});
  const [events,setEvents] = useState<EventRow[]>([]);
  const [endpoints,setEndpoints] = useState<Endpoint[]>([]);
  const [audit,setAudit] = useState<AuditRow[]>([]);
  const [dlq,setDlq] = useState<any[]>([]);
  const [selected,setSelected] = useState<EventRow|null>(null);
  const [tab,setTab] = useState("stream");
  const [notice,setNotice] = useState("");
  const [mobileNav,setMobileNav] = useState(false);
  const [sending,setSending] = useState(false);
  const [eventType,setEventType] = useState("invoice.paid");
  const [idempotencyKey,setIdempotencyKey] = useState(`demo-${Date.now()}`);
  const [payload,setPayload] = useState('{\n  "invoiceId": "inv_2048",\n  "amount": 12900,\n  "currency": "USD"\n}');
  const [endpointName,setEndpointName] = useState("");
  const [endpointUrl,setEndpointUrl] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [o,e,ep,a,d] = await Promise.all([
        api.get<Overview>("/overview"), api.get<EventRow[]>("/events?limit=60"),
        api.get<Endpoint[]>("/endpoints"), api.get<AuditRow[]>("/audit?limit=100"), api.get<any[]>("/dlq")
      ]);
      setOverview(o); setEvents(e); setEndpoints(ep); setAudit(a); setDlq(d);
    } catch (error) { setNotice(error instanceof Error ? error.message : "API unavailable"); }
  }, []);
  useEffect(() => { refresh(); const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, { path: "/socket.io" }); socket.on("ledgerpulse:update", refresh); const timer=setInterval(refresh,15000); return () => { socket.disconnect(); clearInterval(timer); }; }, [refresh]);
  const nav = [{id:"overview",label:"Overview",icon:Gauge},{id:"stream",label:"Live event stream",icon:Radio},{id:"playground",label:"Event sender",icon:Code2},{id:"dlq",label:"Dead-letter queue",icon:ShieldAlert},{id:"endpoints",label:"Endpoints",icon:Webhook},{id:"audit",label:"Audit trail",icon:FileClock}];
  const sendEvent = async () => {
    let data: unknown;
    try { data=JSON.parse(payload); } catch { setNotice("Payload must be valid JSON."); return; }
    setSending(true);
    try {
      const result:any = await api.post("/events",{type:eventType,source:"ledgerpulse-playground",data},{ "Idempotency-Key":idempotencyKey });
      setNotice(result.replayed ? "Idempotent replay · no duplicate event created." : "Event accepted and queued for delivery.");
      await refresh(); setTab("stream");
    } catch(error) { setNotice(error instanceof Error ? error.message : "Unable to send event"); }
    finally { setSending(false); }
  };
  const replay = async (id:string) => {
    try { const result:any=await api.post(`/events/${id}/replay`,{}); setNotice(`${result.replayed} delivery${result.replayed===1?"":"ies"} queued for safe replay.`); await refresh(); }
    catch(error) { setNotice(error instanceof Error ? error.message : "Replay failed"); }
  };
  const createEndpoint = async () => {
    try { await api.post("/endpoints",{name:endpointName,url:endpointUrl}); setEndpointName("");setEndpointUrl("");setNotice("Endpoint created.");await refresh(); }
    catch(error) { setNotice(error instanceof Error ? error.message : "Endpoint creation failed"); }
  };
  const title = nav.find(n=>n.id===tab)?.label || "Overview";
  return <div className="shell">
    <aside className={`sidebar ${mobileNav?"open":""}`}>
      <div className="brand"><div className="brand-mark"><Activity size={19}/></div><div><b>ledgerpulse</b><small>EVENT OPERATIONS</small></div><button className="mobile-close" onClick={()=>setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace"><span className="workspace-dot"/><span>Demo workspace</span><span className="workspace-tag">PUBLIC</span></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{nav.map(item=><button key={item.id} className={`nav-item ${tab===item.id?"active":""}`} onClick={()=>{setTab(item.id);setMobileNav(false);}}><item.icon size={17}/><span>{item.label}</span>{item.id==="dlq"&&overview.dlq>0&&<em>{overview.dlq}</em>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="system-card"><div className="system-top"><span className="live-dot"/> All systems operational</div><small>API · Worker · Reconciliation</small></div><div className="profile"><div className="avatar">LP</div><div><b>LedgerPulse Demo</b><small>Public access mode</small></div></div></div>
    </aside>
    {mobileNav&&<div className="scrim" onClick={()=>setMobileNav(false)}/>}
    <main className="main">
      <header className="topbar"><button className="menu-button" onClick={()=>setMobileNav(true)}><Menu/></button><div className="crumb">Workspace <ChevronRight size={14}/><b>{title}</b></div><div className="top-actions"><span className="api-state"><i/> API connected</span><button className="icon-button" title="Notifications"><Bell size={17}/></button><div className="top-avatar">LP</div></div></header>
      <div className="content">
        <div className="warning"><CircleAlert size={17}/><div><b>Public demo environment</b><span>No authentication is enabled. Anyone with access can view data, create events, manage endpoints, and replay deliveries. Use synthetic data only.</span></div></div>
        <div className="page-heading"><div><div className="eyebrow">WEDNESDAY, DECEMBER 23, 2026 <span>·</span> OPERATIONS</div><h1>{tab==="overview"?"System overview":title}</h1><p>Monitor event flow, delivery reliability, and operational drift.</p></div><button className="button subtle" onClick={refresh}><RefreshCw size={15}/> Refresh</button></div>
        {notice&&<div className="toast"><Check size={16}/>{notice}<button onClick={()=>setNotice("")}><X size={15}/></button></div>}
        <section className="metrics">
          <Metric label="Total events" value={overview.events.toLocaleString()} hint="Accepted into platform" icon={<Layers3/>}/>
          <Metric label="Deliveries" value={overview.deliveries.toLocaleString()} hint="Across all endpoints" icon={<Send/>}/>
          <Metric label="Delivery success" value={`${overview.successRate}%`} hint={`${overview.delivered} delivered`} icon={<Check/>} positive/>
          <Metric label="Dead-letter queue" value={overview.dlq.toString().padStart(2,"0")} hint="Require investigation" icon={<ShieldAlert/>} alert={overview.dlq>0}/>
        </section>
        {tab==="playground"&&<section className="panel playground"><div className="panel-head"><div><div className="eyebrow">INGESTION CONSOLE</div><h2>Send a test event</h2><p>Submit an event and inspect idempotency behavior.</p></div><span className="method">POST /api/events</span></div><div className="form-grid"><label>Event type<input value={eventType} onChange={e=>setEventType(e.target.value)} /></label><label>Idempotency key<input value={idempotencyKey} onChange={e=>setIdempotencyKey(e.target.value)} /></label></div><label className="field-label">Payload · JSON</label><textarea className="code-editor" value={payload} onChange={e=>setPayload(e.target.value)} spellCheck={false}/><div className="playground-foot"><span><span className="live-dot"/> Signed deliveries · HMAC-SHA256</span><button className="button primary" onClick={sendEvent} disabled={sending}><Play size={15}/>{sending?"Sending…":"Send event"}</button></div></section>}
        {tab==="endpoints"&&<section className="panel"><div className="panel-head"><div><h2>Webhook endpoints</h2><p>Destinations subscribed to your event types.</p></div><span className="count-pill">{endpoints.length} endpoints</span></div><div className="endpoint-create"><input placeholder="Endpoint name" value={endpointName} onChange={e=>setEndpointName(e.target.value)}/><input placeholder="https://your-service.com/webhook" value={endpointUrl} onChange={e=>setEndpointUrl(e.target.value)}/><button className="button primary" onClick={createEndpoint} disabled={!endpointName||!endpointUrl}><Plus size={15}/> Add endpoint</button></div><div className="table-wrap"><table><thead><tr><th>ENDPOINT</th><th>DESTINATION</th><th>SUBSCRIPTIONS</th><th>STATUS</th><th/></tr></thead><tbody>{endpoints.map(ep=><tr key={ep._id}><td><b>{ep.name}</b><small className="subline">{short(ep._id)}</small></td><td className="url-cell">{ep.url}</td><td>{ep.subscribedEvents.length?ep.subscribedEvents.join(", "):"All events"}</td><td><Badge status={ep.enabled?"active":"paused"}/></td><td><button className="text-button" onClick={async()=>{await api.patch(`/endpoints/${ep._id}`,{enabled:!ep.enabled});refresh();}}> {ep.enabled?"Pause":"Enable"} </button></td></tr>)}</tbody></table></div></section>}
        {tab==="dlq"&&<section className="panel"><div className="panel-head"><div><h2>Dead-letter queue</h2><p>Exhausted deliveries retained for investigation and replay.</p></div><span className="count-pill danger">{dlq.length} pending</span></div><div className="table-wrap"><table><thead><tr><th>EVENT</th><th>ENDPOINT</th><th>ATTEMPTS</th><th>LAST RESPONSE</th><th/></tr></thead><tbody>{dlq.map((d:any)=><tr key={d._id}><td><b>{d.event?.type||"Unknown event"}</b><small className="subline">{short(d.event?._id||"")}</small></td><td>{d.endpoint?.name||"—"}</td><td>{d.attempts}/{d.maxAttempts}</td><td><span className="status-code">{d.lastStatusCode||"ERR"}</span> {d.lastError||"Delivery failed"}</td><td><button className="button small" onClick={()=>replay(d.event?._id)}><RefreshCw size={14}/> Replay</button></td></tr>)}</tbody></table>{!dlq.length&&<Empty text="No dead-letter deliveries. Queue is clear."/>}</div></section>}
        {tab==="audit"&&<section className="panel"><div className="panel-head"><div><h2>Audit trail</h2><p>Append-only record of platform operations.</p></div><span className="count-pill">INSERT ONLY</span></div><div className="audit-list">{audit.map(row=><div className="audit-row" key={row._id}><div className="audit-icon"><FileClock size={16}/></div><div className="audit-main"><b>{row.action}</b><span>{row.entityType} · {short(row.entityId)}</span></div><time>{fmt(row.createdAt)}</time></div>)}</div></section>}
        {(tab==="overview"||tab==="stream")&&<div className="dashboard-grid"><section className="panel stream-panel"><div className="panel-head"><div><div className="eyebrow">REAL-TIME ACTIVITY</div><h2>Event stream</h2><p>Latest ingested events and delivery states.</p></div><button className="text-button" onClick={()=>setTab("stream")}>View stream <ArrowUpRight size={14}/></button></div><div className="table-wrap"><table><thead><tr><th>EVENT</th><th>STATUS</th><th>DELIVERIES</th><th>RECEIVED</th><th/></tr></thead><tbody>{events.map(ev=><tr key={ev._id} className="event-row" onClick={()=>setSelected(ev)}><td><b>{ev.type}</b><small className="subline">{short(ev._id)} · {ev.source}</small></td><td><Badge status={ev.status}/></td><td><span className="delivery-count">{ev.deliveries?.filter(d=>d.status==="delivered").length||0}/{ev.deliveries?.length||0}</span></td><td className="muted">{fmt(ev.createdAt)}</td><td><ChevronRight size={16}/></td></tr>)}</tbody></table>{!events.length&&<Empty text="No events yet. Send one from the Event sender."/>}</div></section><section className="side-stack"><div className="panel health-panel"><div className="panel-head"><div><div className="eyebrow">PLATFORM HEALTH</div><h2>System status</h2></div><span className="health-pill"><i/> Healthy</span></div><HealthRow label="API availability" value="Operational"/><HealthRow label="Delivery worker" value="Running"/><HealthRow label="Reconciliation" value="Scheduled"/><HealthRow label="MongoDB" value="Connected"/></div><div className="panel quick-panel"><div className="eyebrow">QUICK ACTION</div><h2>Test your pipeline</h2><p>Send a synthetic event through ingestion, signing, and delivery.</p><button className="button primary full" onClick={()=>setTab("playground")}><Code2 size={15}/> Open event sender</button></div><div className="panel mini-panel"><div className="mini-icon"><Database size={17}/></div><div><b>Reconciliation engine</b><p>Periodic drift detection is active.</p></div><span className="live-dot"/></div></section></div>}
        <footer><span>LEDGERPULSE <b>·</b> WEBHOOK OPERATIONS PLATFORM</span><span>Built for reliability <b>·</b> v1.0.0</span></footer>
      </div>
    </main>
    {selected&&<div className="drawer-scrim" onClick={()=>setSelected(null)}><aside className="drawer" onClick={e=>e.stopPropagation()}><div className="drawer-head"><div><div className="eyebrow">EVENT INSPECTOR</div><h2>{selected.type}</h2></div><button className="icon-button" onClick={()=>setSelected(null)}><X size={18}/></button></div><div className="drawer-meta"><span>EVENT ID</span><code>{selected._id}</code><span>RECEIVED</span><b>{fmt(selected.createdAt)}</b><span>IDEMPOTENCY KEY</span><code>{selected.idempotencyKey}</code></div><h3>Delivery timeline</h3>{selected.deliveries?.length?selected.deliveries.map(d=><div className="timeline-item" key={d._id}><div className={`timeline-dot ${d.status}`}/><div><b>{d.endpoint?.name||"Webhook endpoint"}</b><span>{d.status} · {d.attempts} attempt(s)</span>{d.lastError&&<small>{d.lastError}</small>}</div><Badge status={d.status}/></div>):<Empty text="No matching endpoint subscriptions."/>}<h3>Event payload</h3><pre className="payload-preview">{JSON.stringify(selected.payload,null,2)}</pre><button className="button subtle full" onClick={()=>{setSelected(null);setTab("dlq");}}>Open delivery console <ArrowUpRight size={14}/></button></aside></div>}
  </div>;
}
function Metric({label,value,hint,icon,positive,alert}:{label:string;value:string;hint:string;icon:React.ReactNode;positive?:boolean;alert?:boolean}){return <div className="metric-card"><div className="metric-top"><span>{label}</span><i className={alert?"alert":""}>{icon}</i></div><div className="metric-value">{value}</div><div className={`metric-hint ${positive?"good":""}`}>{hint}</div></div>}
function HealthRow({label,value}:{label:string;value:string}){return <div className="health-row"><span><i className="live-dot"/>{label}</span><b>{value}</b></div>}
function Empty({text}:{text:string}){return <div className="empty"><Activity size={20}/>{text}</div>}
