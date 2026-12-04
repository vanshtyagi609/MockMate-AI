import { useEffect, useState } from "react";
import { Routes, Route, NavLink, useNavigate, useLocation, Navigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { LayoutDashboard, BriefcaseBusiness, ClipboardList, Bookmark, FileText, Bot, ChartNoAxesCombined, Settings as SettingsIcon, Search, Bell, ChevronLeft, Menu, Plus, Upload, MapPin, ArrowUpRight, X, Trash2, Send, Copy, Sparkles, RefreshCw, ExternalLink, Building2, Pencil, Check, UserRound, ArrowRight, LogOut } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { api } from "./api";
import AdminCompanies from "./AdminCompanies";

const nav = [
  ["/","Overview",LayoutDashboard],["/jobs","Find Jobs",BriefcaseBusiness],["/applications","My Applications",ClipboardList],
  ["/saved","Saved Jobs",Bookmark],["/resume","Resume Studio",FileText],["/assistant","AI Career Assistant",Bot],
  ["/analytics","Analytics",ChartNoAxesCombined],["/profile","Profile",UserRound],["/settings","Settings",SettingsIcon]
];

function Shell({children,user,onLogout}) {
  const [collapsed,setCollapsed]=useState(false), [mobile,setMobile]=useState(false);
  const [notifications,setNotifications]=useState([]),[showNotifications,setShowNotifications]=useState(false);
  const location=useLocation();
  const visibleNav=user?.role==="admin"?[...nav,["/admin/sources","Company sources",Building2]]:nav;
  const title=visibleNav.find(([path])=>path===location.pathname)?.[1] || "MockMate";
  useEffect(()=>{api.get("/notifications").then(({data})=>setNotifications(data)).catch(()=>{})},[]);
  async function markRead(id){await api.patch(`/notifications/${id}/read`);setNotifications(items=>items.map(item=>item._id===id?{...item,readAt:new Date().toISOString()}:item))}
  return <div className={`shell ${collapsed?"collapsed":""}`}>
    <aside className={`sidebar ${mobile?"open":""}`}>
      <div className="brand"><div className="brand-mark"><Sparkles size={18}/></div>{!collapsed&&<span>MockMate <b>AI</b></span>}</div>
      <button className="collapse" onClick={()=>setCollapsed(!collapsed)}><ChevronLeft size={16}/></button>
      <nav>{visibleNav.map(([path,label,Icon])=>{const active=location.pathname===path; return <NavLink key={path} to={path} onClick={()=>setMobile(false)} className={active?"active":""}><Icon size={18}/>{!collapsed&&<span>{label}</span>}</NavLink>})}</nav>
      <div className="profile"><div className="avatar">{user?.name?.[0]?.toUpperCase() || "U"}</div>{!collapsed&&<div><strong>{user?.name||"User"}</strong><small>{user?.email}</small></div>}</div>
    </aside>
    {mobile&&<button className="overlay" onClick={()=>setMobile(false)} aria-label="Close navigation"/>}
    <main>
      <header className="topbar"><button className="menu" onClick={()=>setMobile(true)}><Menu size={20}/></button><div><p>Workspace</p><h1>{title}</h1></div>
        <div className="top-actions"><div className="notification-wrap"><button className="icon-btn notification-button" aria-label="Notifications" onClick={()=>setShowNotifications(!showNotifications)}><Bell size={18}/>{notifications.some(item=>!item.readAt)&&<i/>}</button>{showNotifications&&<div className="notification-popover"><strong>Job alerts</strong>{notifications.length?notifications.slice(0,6).map(item=><button key={item._id} onClick={()=>markRead(item._id)}><span>{item.job?.title||"New job"} at {item.job?.company||"a company"} · {item.matchScore}% match</span>{!item.readAt&&<i/>}</button>):<p>No high-match job alerts yet.</p>}</div>}</div><button className="icon-btn" onClick={onLogout} title="Log out" aria-label="Log out"><LogOut size={17}/></button></div>
      </header>
      <div className="content"><AnimatePresence mode="wait"><motion.div key={location.pathname} initial={{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:.18}}>{children}</motion.div></AnimatePresence></div>
    </main>
  </div>;
}

function Login({onLogin}) {
  const location=useLocation(), navigate=useNavigate();
  const mode=location.pathname==="/signup"?"register":"login";
  const [form,setForm]=useState({name:"",email:"",password:""}), [error,setError]=useState("");
  async function handleSubmit(e){e.preventDefault();setError("");try{const {data}=await api.post(`/auth/${mode==="login"?"login":"register"}`,form);onLogin(data);}catch(err){setError(err.response?.data?.message||"Unable to continue");}}
  return <div className="auth"><div className="auth-art"><NavLink className="brand" to="/"><div className="brand-mark"><Sparkles size={18}/></div><span>MockMate <b>AI</b></span></NavLink><div><p>Career workspace</p><h2>Make your next move<br/>feel like your own.</h2><span className="auth-art-note">A calmer, smarter space for the work behind your next opportunity.</span></div><span className="auth-art-foot">Thoughtful tools for your career, at every stage.</span></div>
    <form onSubmit={handleSubmit}><div className="auth-form"><h1>{mode==="login"?"Welcome back":"Create your workspace"}</h1><p>{mode==="login"?"Continue managing your career journey.":"Start organizing your job search today."}</p>
      {mode==="register"&&<label>Full name<input required value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})}/></label>}
      <label>Email address<input type="email" required value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})}/></label>
      <label>Password<input type="password" minLength={8} required value={form.password} onChange={(e)=>setForm({...form,password:e.target.value})}/></label>
      {error&&<div className="error">{error}</div>}<button className="primary" type="submit">{mode==="login"?"Sign in":"Create account"}<ArrowRight size={16}/></button>
      <button type="button" className="text-btn" onClick={()=>navigate(mode==="login"?"/signup":"/login")}>{mode==="login"?"New to MockMate? Create account":"Already have an account? Sign in"}</button>
    </div></form></div>;
}

function Landing(){
  const navigate=useNavigate();
  return <main className="landing min-h-screen">
    <header className="landing-nav"><NavLink className="brand" to="/"><div className="brand-mark"><Sparkles size={18}/></div><span>MockMate <b>AI</b></span></NavLink><nav><a href="#approach">Our approach</a><a href="#workspace">Your workspace</a></nav><div><button className="secondary" onClick={()=>navigate("/login")}>Sign in</button><button className="primary" onClick={()=>navigate("/signup")}>Get started <ArrowRight size={15}/></button></div></header>
    <section className="landing-hero">
      <div className="landing-copy"><span className="eyebrow"><span/> YOUR CAREER, WITH INTENTION</span><h1>A more considered<br/>way to find <em>what’s next.</em></h1><p>Less noise. More clarity. Bring your job search, applications, and career thinking into one thoughtful workspace.</p><div className="landing-actions"><button className="primary" onClick={()=>navigate("/signup")}>Build your workspace <ArrowRight size={16}/></button><button className="quiet-link" onClick={()=>navigate("/login")}>I already have an account <ArrowRight size={15}/></button></div><div className="landing-note"><Sparkles size={15}/> A focused space for the work between opportunities.</div></div>
      <div className="landing-art" aria-label="Career workspace preview"><div className="preview-top"><span className="preview-dot"/><span>YOUR CAREER DESK</span><span className="preview-date">TODAY / 01</span></div><div className="preview-greeting">A little progress,<br/><em>every day.</em></div><div className="preview-divider"/><div className="preview-row"><span>01</span><div><strong>Find work that fits</strong><small>Explore opportunities with context</small></div><ArrowRight size={15}/></div><div className="preview-row"><span>02</span><div><strong>Keep your momentum</strong><small>One clear view of your pipeline</small></div><ArrowRight size={15}/></div><div className="preview-row"><span>03</span><div><strong>Show up prepared</strong><small>Bring your best thinking forward</small></div><ArrowRight size={15}/></div><div className="preview-stamp"><Sparkles size={15}/> MOCKMATE / AI</div></div>
    </section>
    <section className="landing-bottom" id="approach"><span>CAREER MOMENTUM, WITHOUT THE CLUTTER</span><p>Discover thoughtfully. Prepare with confidence. Keep moving forward.</p></section>
    <footer className="landing-footer" id="workspace"><span>MockMate AI</span><span>Designed for your next chapter.</span></footer>
  </main>;
}

function PageHeader({title,subtitle,action}){return <div className="page-head"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action}</div>}
function Empty({title,text,action}){return <div className="empty"><div className="empty-icon"><BriefcaseBusiness size={22}/></div><h3>{title}</h3><p>{text}</p>{action}</div>}

function Overview({user}) {
  const [data,setData]=useState({applications:[],jobs:[],savedJobs:[]});
  const [loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{Promise.all([api.get("/applications"),api.get("/jobs",{params:{limit:3}}),api.get("/jobs/saved")]).then(([a,j,s])=>setData({applications:a.data,jobs:j.data.jobs,savedJobs:s.data})).catch(err=>setError(err.response?.data?.message||"Could not load your workspace data")).finally(()=>setLoading(false))},[]);
  const stats=[["Applications",data.applications.length,"All stages"],["Saved jobs",data.savedJobs.length,"Saved opportunities"],["Interviews",data.applications.filter(a=>a.status==="Interview").length,"Upcoming"],["Pending",data.applications.filter(a=>["Applied","Assessment"].includes(a.status)).length,"In progress"]];
  const chart=["Interested","Applied","Assessment","Interview","Offer"].map(status=>({day:status,applications:data.applications.filter(application=>application.status===status).length}));
  return <>
    <PageHeader title={`Welcome back, ${user?.name?.split(" ")[0] || "there"}`} subtitle="Here is what is happening with your job search."/>
    {loading&&<p className="loading-label" role="status">Gathering your workspace…</p>}
    {error&&<div className="error" role="alert">{error}</div>}
    <div className="stats">{stats.map(([label,value,note],i)=><motion.div className="stat" key={label} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{delay:i*.05}}><p>{label}</p><strong>{value}</strong><small>{note}</small></motion.div>)}</div>
    <div className="grid-2"><section className="panel"><PageHeader title="Your pipeline" subtitle="Applications by stage"/><div className="chart"><ResponsiveContainer><BarChart data={chart}><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:"#92939d",fontSize:9}}/><YAxis axisLine={false} tickLine={false} tick={{fill:"#92939d",fontSize:9}}/><Tooltip contentStyle={{background:"#1b1d22",border:"1px solid #303139",borderRadius:8,color:"#f4f2ee"}} itemStyle={{color:"#f4f2ee"}}/><Bar dataKey="applications" fill="#a78bfa" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div></section>
      <section className="panel"><PageHeader title="Recent applications" subtitle="Latest tracker updates"/>{data.applications.length?<div className="list">{data.applications.slice(0,4).map(a=><div className="list-row" key={a._id}><div className="logo-dot">{a.company?.[0]}</div><div><strong>{a.title}</strong><p>{a.company}</p></div><span className={`status ${a.status.toLowerCase()}`}>{a.status}</span></div>)}</div>:<Empty title="No applications yet" text="Add your first application to start tracking progress."/>}</section>
      <section className="panel dashboard-jobs"><PageHeader title="A few to explore" subtitle="Recent opportunities"/>{data.jobs.length?<div className="list">{data.jobs.slice(0,3).map(job=><div className="list-row" key={job._id}><div className="logo-dot">{job.company?.[0]}</div><div><strong>{job.title}</strong><p>{job.company} · {job.location||"Location not specified"}</p></div>{job.match&&<span className="match-badge"><Sparkles size={12}/>{job.match.matchScore}%</span>}</div>)}</div>:<Empty title="No roles to show yet" text="Explore the live job feed when new openings are available."/>}<NavLink className="text-link" to="/jobs">Explore jobs <ArrowRight size={14}/></NavLink></section></div>
  </>;
}

function Jobs() {
  const [jobs,setJobs]=useState([]),[filters,setFilters]=useState({q:"",role:"",location:"",experience:"",workMode:"",source:"",minSalary:"",minMatch:""});
  const location=useLocation();
  const [tab,setTab]=useState(()=>new URLSearchParams(location.search).get("tab")==="best"?"best":"all"),[providers,setProviders]=useState([]),[loading,setLoading]=useState(false),[refreshing,setRefreshing]=useState(false);
  const [selectedJob,setSelectedJob]=useState(null),[match,setMatch]=useState(null),[preparation,setPreparation]=useState(null),[detailLoading,setDetailLoading]=useState(false);
  const [working,setWorking]=useState(""),[notice,setNotice]=useState(""),[resumeAvailable,setResumeAvailable]=useState(false);
  async function load(){setLoading(true);try{const {data}=await api.get("/jobs",{params:{...filters,tab}});setJobs(data.jobs);setResumeAvailable(data.resumeAvailable);setNotice("")}catch(error){setNotice(error.response?.data?.message||"Could not load jobs")}finally{setLoading(false)}}
  useEffect(()=>{api.get("/jobs/sources").then(({data})=>setProviders(data.providers)).catch(()=>{})},[]);
  useEffect(()=>{load()},[tab]);
  async function refresh(){setRefreshing(true);setNotice("");try{const {data}=await api.post("/jobs/refresh",{force:true});setProviders(data.providers||[]);const added=data.results.reduce((sum,result)=>sum+(result.added||0),0);setNotice(added?`Refresh complete. ${added} new listing${added===1?"":"s"} added.`:"Refresh complete. No new listings found; see provider statuses below.");await load()}catch(error){setNotice(error.response?.data?.message||"Could not refresh job sources")}finally{setRefreshing(false)}}
  async function save(id){try{await api.post(`/jobs/${id}/save`);setNotice("Job saved")}catch(error){setNotice(error.response?.data?.message||"Could not save this job")}}
  async function showDetails(job){setSelectedJob(job);setMatch(job.match||null);setPreparation(null);setNotice("");setDetailLoading(true);try{const {data}=await api.get(`/jobs/${job._id}/details`);setSelectedJob(current=>current?{...current,...data}:data)}catch(error){setNotice(error.response?.data?.message||"Could not load full posting details")}finally{setDetailLoading(false)}}
  async function analyzeMatch(){setWorking("match");setNotice("");try{const {data}=await api.post(`/jobs/${selectedJob._id}/match`);setMatch(data)}catch(error){setNotice(error.response?.data?.message||"Could not compare this job")}finally{setWorking("")}}
  async function prepareApplication(){setWorking("prepare");setNotice("");try{const {data}=await api.post(`/ai/prepare/${selectedJob._id}`);setPreparation(data)}catch(error){setNotice(error.response?.data?.message||"Could not prepare application materials")}finally{setWorking("")}}
  async function trackJob(job){try{await api.post(`/jobs/${job._id}/track`);setNotice(`Added ${job.title} to your application tracker`)}catch(error){setNotice(error.response?.data?.message||"Could not add application")}}
  async function addToTracker(){if(selectedJob)await trackJob(selectedJob)}
  const tabs=[["all","All jobs"],["best","Best matches"],["recent","Recently posted"],["remote","Remote jobs"],["saved","Saved jobs"]];
  return <>
    <PageHeader title="Find Jobs" subtitle="Verified openings from SmartRecruiters company career pages." action={<button className="secondary" onClick={refresh} disabled={refreshing}><RefreshCw size={16} className={refreshing?"spin":""}/>{refreshing?"Refreshing…":"Refresh sources"}</button>}/>
    {notice&&<div className="notice-box">{notice}</div>}
    <div className="job-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?"selected":""} onClick={()=>setTab(id)}>{label}</button>)}</div>
    <form className="job-filters" onSubmit={e=>{e.preventDefault();load()}}>
      <label><Search size={15}/><input placeholder="Title, company, skill" value={filters.q} onChange={e=>setFilters({...filters,q:e.target.value})}/></label>
      <input placeholder="Role" value={filters.role} onChange={e=>setFilters({...filters,role:e.target.value})}/>
      <input placeholder="Location" value={filters.location} onChange={e=>setFilters({...filters,location:e.target.value})}/>
      <input placeholder="Experience" value={filters.experience} onChange={e=>setFilters({...filters,experience:e.target.value})}/>
      <input placeholder="Department" value={filters.department||""} onChange={e=>setFilters({...filters,department:e.target.value})}/>
      <select value={filters.workMode} onChange={e=>setFilters({...filters,workMode:e.target.value})}><option value="">Any work mode</option><option value="remote">Remote</option><option value="hybrid">Hybrid</option><option value="onsite">Onsite</option></select>
      <select value={filters.source} onChange={e=>setFilters({...filters,source:e.target.value})}><option value="">All sources</option>{providers.map(p=><option key={p.provider} value={p.provider}>{p.provider}</option>)}</select>
      <input type="number" min="0" placeholder="Min salary (annual)" value={filters.minSalary} onChange={e=>setFilters({...filters,minSalary:e.target.value})}/>
      <input type="number" min="0" max="100" placeholder="Min match %" value={filters.minMatch} onChange={e=>setFilters({...filters,minMatch:e.target.value})}/>
      <button className="primary"><Search size={15}/> Apply filters</button>
    </form>
    <div className="provider-status">{providers.map(p=><span key={p.provider} className={p.status==="configured"?"provider-on":"provider-off"} title={p.message}>{p.provider}: {p.status==="configured"?`${p.configuredBoards.length} board${p.configuredBoards.length===1?"":"s"}`:"unavailable"}</span>)}</div>
    {loading?<div className="job-grid">{[1,2,3].map(n=><div className="job-card skeleton" key={n}/>)}</div>:jobs.length?<div className="job-grid">{jobs.map(job=><motion.article className="job-card" key={job._id} whileHover={{y:-2}}><div className="job-top"><div className="company-logo">{job.company?.[0]}</div><button className="icon-btn" onClick={()=>save(job._id)} aria-label="Save job"><Bookmark size={17}/></button></div><span className="source">{job.sourceName||job.source} · {job.source==="demo"?"DEMO":job.source}</span><h3>{job.title}</h3><p className="company">{job.company}</p><p className="meta"><MapPin size={14}/>{job.location || "Location not specified"} · {job.workMode||"Work mode not stated"}</p><p className="meta">{job.experience||"Experience not stated"} · {job.salary||"Salary not provided"}{job.department?` · ${job.department}`:""}</p><p className="description">{job.description}</p>{job.match?<><div className="match-badge"><Sparkles size={14}/>{job.match.matchScore}% match</div><div className="tags">{job.match.matchedSkills.slice(0,4).map(s=><span className="skill-match" key={s}>{s}</span>)}{job.match.missingSkills.slice(0,3).map(s=><span className="skill-missing" key={s}>{s}</span>)}</div></>:<p className="meta">{resumeAvailable?"Match unavailable":"Upload a resume for your match score"}</p>}<div className="job-foot"><span>{job.postedAt?new Date(job.postedAt).toLocaleDateString():"Posting date unavailable"}</span><button className="secondary" onClick={()=>showDetails(job)}>Match details <ArrowUpRight size={15}/></button></div><div className="job-actions"><a className="secondary" href={job.applicationUrl||job.url} target="_blank" rel="noreferrer">{job.applicationUrl?"Apply on source":"View source"} <ExternalLink size={14}/></a><button className="secondary" onClick={()=>trackJob(job)}>Track application</button></div></motion.article>)}</div>:<Empty title={tab==="saved"?"No saved listings":"No matching listings found"} text={providers.some(p=>p.status==="configured")?"Adjust your filters or refresh the configured providers.":"Add a verified SmartRecruiters company under Admin > Company sources, then refresh the feed."}/>}
    {selectedJob&&<Modal title={`${selectedJob.title} · ${selectedJob.company}`} onClose={()=>setSelectedJob(null)}>
      <div className="job-details">{detailLoading&&<p className="muted">Loading full posting…</p>}<p className="meta"><MapPin size={14}/>{selectedJob.location||"Location not specified"} · {selectedJob.workMode||"Work mode not specified"} · {selectedJob.experience||"Experience not specified"}{selectedJob.department?` · ${selectedJob.department}`:""}</p><p>{selectedJob.description}</p><div className="tags">{selectedJob.skills?.map(skill=><span key={skill}>{skill}</span>)}</div><p className="source">{selectedJob.source==="demo"?"Demo listing, not a verified vacancy":"External listing"}</p>
        <div className="detail-actions"><button className="secondary" onClick={analyzeMatch} disabled={Boolean(working)}>{working==="match"?"Comparing...":"Analyze resume match"}</button><button className="primary" onClick={prepareApplication} disabled={Boolean(working)}>{working==="prepare"?"Preparing...":"Prepare application"}</button><button className="secondary" onClick={addToTracker}>Add to tracker</button></div>
        <a className="secondary original-link" href={selectedJob.applicationUrl||selectedJob.url} target="_blank" rel="noreferrer">{selectedJob.applicationUrl?"Open original application page":"Open company careers page"} <ExternalLink size={14}/></a>
        {match&&<section className="match-result"><h3>{match.matchScore}% match</h3><p>{match.explanation}</p><small>{match.scoring.formula}</small><p>Experience: {match.experienceCompatibility} · Location: {match.locationCompatibility} · Resume/job similarity: {match.semanticSimilarity}%</p><h4>Matched skills</h4><div className="tags">{match.matchedSkills.length?match.matchedSkills.map(skill=><span key={skill}>{skill}</span>):<span>None identified</span>}</div><h4>Skills to address</h4><div className="tags">{match.missingSkills.length?match.missingSkills.map(skill=><span key={skill}>{skill}</span>):<span>None listed</span>}</div></section>}
        {preparation&&<section className="prep-result"><p className="notice">{preparation.demo?"Demo draft":"AI-generated draft"} — review and edit before using. Nothing has been sent.</p>{["summary","coverLetter","email","outreach"].map(key=><label key={key}>{({summary:"Resume suggestions",coverLetter:"Cover letter",email:"Application email",outreach:"Recruiter message"})[key]}<textarea rows={key==="summary"?3:6} value={preparation[key]||""} onChange={e=>setPreparation({...preparation,[key]:e.target.value})}/></label>)}<h4>Interview questions</h4><ul>{preparation.interviewQuestions?.map((q,i)=><li key={i}>{q}</li>)}</ul></section>}
      </div>
    </Modal>}
  </>;
}

function Applications() {
  const statuses=["Interested","Applied","Assessment","Interview","Offer","Rejected","Withdrawn"];
  const [items,setItems]=useState([]),[show,setShow]=useState(false),[form,setForm]=useState({company:"",title:"",location:"",status:"Interested",jobUrl:""}),[loading,setLoading]=useState(true),[error,setError]=useState("");
  async function load(){setLoading(true);try{const {data}=await api.get("/applications");setItems(data);setError("")}catch(err){setError(err.response?.data?.message||"Could not load applications")}finally{setLoading(false)}} useEffect(()=>{load()},[]);
  async function add(e){e.preventDefault();try{await api.post("/applications",form);setShow(false);setForm({company:"",title:"",location:"",status:"Interested",jobUrl:""});load()}catch(err){setError(err.response?.data?.message||"Could not add application")}}
  async function move(id,status){try{await api.patch(`/applications/${id}`,{status});load()}catch(err){setError(err.response?.data?.message||"Could not update application status")}}
  async function remove(id){if(confirm("Delete this application?")){try{await api.delete(`/applications/${id}`);load()}catch(err){setError(err.response?.data?.message||"Could not delete application")}}}
  return <><PageHeader title="My Applications" subtitle="Track every opportunity from first interest to offer." action={<button className="primary" onClick={()=>setShow(true)}><Plus size={16}/> Add application</button>}/>
    {error&&<div className="error" role="alert">{error}</div>}{loading?<div className="panel loading-card" role="status">Loading your application pipeline…</div>:items.length?<div className="kanban">{statuses.map(status=><section className="kanban-col" key={status}><div className="kanban-head"><strong>{status}</strong><span>{items.filter(i=>i.status===status).length}</span></div>{items.filter(i=>i.status===status).map(item=><article className="kanban-card" key={item._id}><div className="card-menu"><div className="logo-dot">{item.company?.[0]}</div><button onClick={()=>remove(item._id)} aria-label="Delete"><Trash2 size={14}/></button></div><h3>{item.title}</h3><p>{item.company}</p><p className="meta">{item.location||"Location not set"}</p><select value={item.status} onChange={e=>move(item._id,e.target.value)}>{statuses.map(s=><option key={s}>{s}</option>)}</select></article>)}</section>)}</div>:<Empty title="Your application pipeline is empty" text="Create an application to begin tracking its status." action={<button className="primary" onClick={()=>setShow(true)}><Plus size={16}/> Add application</button>}/>}
    {show&&<Modal title="Add application" onClose={()=>setShow(false)}><form onSubmit={add} className="form"><label>Company<input required value={form.company} onChange={e=>setForm({...form,company:e.target.value})}/></label><label>Job title<input required value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label><label>Location<input value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/></label><label>Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><label>Job URL<input type="url" value={form.jobUrl} onChange={e=>setForm({...form,jobUrl:e.target.value})}/></label><button className="primary">Add application</button></form></Modal>}
  </>;
}

function Modal({title,onClose,children}){return <motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}}><motion.div className="modal" initial={{scale:.97,y:8}} animate={{scale:1,y:0}}><div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}><X size={18}/></button></div>{children}</motion.div></motion.div>}

function SavedJobs() {
  const [jobs,setJobs]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  async function load(){setLoading(true);try{const {data}=await api.get("/jobs/saved");setJobs(data);setError("")}catch(err){setError(err.response?.data?.message||"Could not load saved jobs")}finally{setLoading(false)}}useEffect(()=>{load()},[]);
  async function remove(id){try{await api.delete(`/jobs/${id}/save`);load()}catch(err){setError(err.response?.data?.message||"Could not remove saved job")}}
  return <><PageHeader title="Saved Jobs" subtitle="Jobs you want to revisit or turn into applications."/>{error&&<div className="error" role="alert">{error}</div>}{loading?<div className="panel loading-card" role="status">Loading saved jobs…</div>:<><div className="job-grid">{jobs.map(job=><article className="job-card" key={job._id}><div className="job-top"><div className="company-logo">{job.company?.[0]}</div><button className="icon-btn" onClick={()=>remove(job._id)} aria-label={`Remove ${job.title} from saved jobs`}><Trash2 size={16}/></button></div><h3>{job.title}</h3><p className="company">{job.company}</p><p className="meta">{job.location}</p><div className="tags">{job.skills?.map(s=><span key={s}>{s}</span>)}</div></article>)}</div>{!jobs.length&&<Empty title="Nothing saved yet" text="Save jobs from the discovery page to keep them here."/>}</>}</>;
}

function ResumeStudio(){
  const navigate=useNavigate();
  const [resume,setResume]=useState(null),[uploading,setUploading]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
  async function load(){try{const {data}=await api.get("/resumes");setResume(data[0]||null)}catch(err){setError(err.response?.data?.message||"Could not load your resume")}finally{setLoading(false)}}useEffect(()=>{load()},[]);
  async function upload(e){const file=e.target.files[0];if(!file)return;setUploading(true);setError("");const form=new FormData();form.append("resume",file);try{const {data}=await api.post("/resumes",form);setResume(data);navigate("/jobs?tab=best")}catch(err){setError(err.response?.data?.message||"Upload failed")}finally{setUploading(false)}}
  return <>
    <PageHeader title="Resume Studio" subtitle="Upload, assess, and refine your resume." action={<label className="primary upload"><Upload size={16}/>{uploading?"Analyzing...":"Upload PDF"}<input type="file" accept=".pdf,application/pdf" onChange={upload}/></label>}/>
    {error&&<div className="error">{error}</div>}
    {loading?<div className="panel loading-card" role="status">Checking your resume…</div>:resume?
      <div className="resume-layout">
        <section className="panel score-panel">
          <div className="score-ring" style={{"--score":`${resume.analysis?.score||0}%`}}><strong>{resume.analysis?.score||0}</strong><span>score</span></div>
          <p className="score-note">{resume.analysis?.mode==="demo"?"Local demo estimate":"AI assessment"} · Not a prediction of employment or selection.</p>
          {resume.analysis?.scores&&<div className="score-breakdown">{Object.entries(resume.analysis.scores).map(([name,value])=><div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>}
        </section>
        <section className="panel">
          <h3>Detected skills</h3>
          <div className="tags">{resume.analysis?.skills?.length?resume.analysis.skills.map(s=><span key={s}>{s}</span>):<p className="muted">No known technical skills detected.</p>}</div>
          {resume.analysis?.education?.length>0&&<><h3>Education</h3><ul>{resume.analysis.education.map((item,i)=><li key={i}>{item}</li>)}</ul></>}
          {resume.analysis?.experience?.length>0&&<><h3>Experience</h3><ul>{resume.analysis.experience.map((item,i)=><li key={i}>{item}</li>)}</ul></>}
        </section>
        <section className="panel wide">
          <h3>Professional summary</h3>
          <p>{resume.analysis?.summary}</p>
          {resume.analysis?.strengths?.length>0&&<><h3>Strengths</h3><ul>{resume.analysis.strengths.map((item,i)=><li key={i}>{item}</li>)}</ul></>}
          <h3>Improvement areas</h3>
          <ul>{resume.analysis?.improvements?.map((item,i)=><li key={i}>{item}</li>)}</ul>
          {resume.analysis?.bulletSuggestions?.length>0&&<><h3>Bullet point suggestions</h3><ul>{resume.analysis.bulletSuggestions.map((item,i)=><li key={i}>{item}</li>)}</ul></>}
          <button className="primary" onClick={()=>navigate("/jobs?tab=best")}><Sparkles size={15}/> Find matching jobs</button>
        </section>
      </div>:
      <Empty title="Upload your resume" text="PDF resumes are extracted securely and analyzed for skills and improvement areas." action={<label className="primary upload"><Upload size={16}/>Choose PDF<input type="file" accept=".pdf,application/pdf" onChange={upload}/></label>}/>}
  </>;
}

function Assistant(){
  const [messages,setMessages]=useState([{role:"assistant",content:"Hi! I can help prepare an application, explain a job, or improve your resume. What would you like to work on?"}]),[input,setInput]=useState(""),[loading,setLoading]=useState(false),[conversationId,setConversationId]=useState(null);
  useEffect(()=>{api.get("/ai/conversations").then(({data})=>{if(data[0]){setConversationId(data[0]._id);setMessages(data[0].messages)}}).catch(()=>{})},[]);
  async function send(e){e.preventDefault();if(!input.trim()||loading)return;const text=input;setInput("");setMessages(m=>[...m,{role:"user",content:text}]);setLoading(true);try{const {data}=await api.post("/ai/chat",{message:text,conversationId});setConversationId(data.conversationId);setMessages(m=>[...m,{role:"assistant",content:data.reply,demo:data.demo}])}catch(error){setMessages(m=>[...m,{role:"assistant",content:error.response?.data?.message||"The assistant could not respond. Please try again."}])}finally{setLoading(false)}}
  async function copy(text){await navigator.clipboard?.writeText(text)}
  return <div className="assistant-layout"><section className="chat"><PageHeader title="Career Assistant" subtitle="Uses your workspace resume and applications for tailored guidance."/><div className="prompts">{["Improve my professional summary","Draft a recruiter email","Prepare interview questions"].map(p=><button key={p} onClick={()=>setInput(p)}>{p}</button>)}</div><div className="messages">{messages.map((m,i)=><div className={`message ${m.role}`} key={i}><div className="message-role">{m.role==="assistant"?"MockMate AI":"You"} {m.demo&&<span className="source">DEMO RESPONSE</span>}</div><p>{m.content}</p>{m.role==="assistant"&&<button className="copy" onClick={()=>copy(m.content)}><Copy size={14}/>Copy</button>}</div>)}{loading&&<div className="typing"><span/><span/><span/></div>}</div><form className="chat-form" onSubmit={send}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about your resume, a role, or an application..."/><button className="primary" aria-label="Send"><Send size={17}/></button></form></section></div>;
}

function Analytics(){
  const [apps,setApps]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{api.get("/applications").then(r=>setApps(r.data)).catch(err=>setError(err.response?.data?.message||"Could not load analytics")).finally(()=>setLoading(false))},[]);
  const data=["Interested","Applied","Assessment","Interview","Offer","Rejected","Withdrawn"].map(status=>({name:status,value:apps.filter(a=>a.status===status).length})).filter(d=>d.value);
  const colors=["#a78bfa","#7daaff","#b59dff","#84c9a0","#e7c77b","#e48c8c","#8f909b"];
  return <><PageHeader title="Analytics" subtitle="Understand the shape and progress of your search."/>{error&&<div className="error" role="alert">{error}</div>}{loading?<div className="panel loading-card" role="status">Loading career analytics…</div>:<div className="grid-2"><section className="panel"><h3>Application status</h3><div className="chart">{data.length?<ResponsiveContainer><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius={58} outerRadius={90} paddingAngle={3}>{data.map((_,i)=><Cell key={i} fill={colors[i%colors.length]}/>)}</Pie><Tooltip contentStyle={{background:"#1b1d22",border:"1px solid #303139",borderRadius:8,color:"#f4f2ee"}} itemStyle={{color:"#f4f2ee"}}/></PieChart></ResponsiveContainer>:<Empty title="No analytics yet" text="Application status data will appear here."/>}</div></section><section className="panel"><h3>Summary</h3><div className="analytics-list"><div><span>Total applications</span><strong>{apps.length}</strong></div><div><span>Interview stage</span><strong>{apps.filter(a=>a.status==="Interview").length}</strong></div><div><span>Offers</span><strong>{apps.filter(a=>a.status==="Offer").length}</strong></div></div></section></div>}</>;
}
function Profile({user}){
  const navigate=useNavigate();
  return <><PageHeader title="Your profile" subtitle="A clear view of the details connected to your career workspace."/><section className="profile-hero panel"><div className="profile-monogram">{user?.name?.[0]?.toUpperCase()||"U"}</div><div className="profile-copy"><span className="eyebrow">YOUR ACCOUNT</span><h3>{user?.name||"Your profile"}</h3><p>{user?.email}</p></div><span className="profile-member">MockMate member</span></section><div className="grid-2 profile-panels"><section className="panel"><span className="eyebrow">ACCOUNT DETAILS</span><h3>Personal information</h3><div className="profile-detail"><span>Full name</span><strong>{user?.name||"—"}</strong></div><div className="profile-detail"><span>Email address</span><strong>{user?.email||"—"}</strong></div><p className="muted profile-caption">Your account identity is managed securely through your existing sign-in.</p></section><section className="panel"><span className="eyebrow">CAREER CONTEXT</span><h3>Make recommendations yours</h3><p className="muted">Set the roles, locations, and work styles that matter to you. Your preferences help shape the opportunities you see.</p><button className="secondary" onClick={()=>navigate("/settings")}>Manage job preferences <ArrowRight size={15}/></button></section></div></>;
}
function Settings({user,onLogout}){
  const [preferences,setPreferences]=useState({preferredRoles:"",preferredLocations:"",workModes:[],experienceLevel:"",minSalary:"",employmentTypes:""});
  const [notice,setNotice]=useState("");
  useEffect(()=>{api.get("/profile").then(({data})=>setPreferences({
    preferredRoles:(data.preferredRoles||[]).join(", "),
    preferredLocations:(data.preferredLocations||[]).join(", "),
    workModes:data.workModes||[],
    experienceLevel:data.experienceLevel||"",
    minSalary:data.minSalary??"",
    employmentTypes:(data.employmentTypes||[]).join(", ")
  })).catch(()=>setNotice("Could not load job preferences"))},[]);
  async function save(e){e.preventDefault();try{await api.put("/profile",{
    preferredRoles:preferences.preferredRoles.split(",").map(value=>value.trim()).filter(Boolean),
    preferredLocations:preferences.preferredLocations.split(",").map(value=>value.trim()).filter(Boolean),
    workModes:preferences.workModes,
    experienceLevel:preferences.experienceLevel,
    minSalary:preferences.minSalary===""?null:Number(preferences.minSalary),
    employmentTypes:preferences.employmentTypes.split(",").map(value=>value.trim()).filter(Boolean)
  });setNotice("Job preferences saved")}catch(error){setNotice(error.response?.data?.message||"Could not save preferences")}}
  function toggleMode(mode){setPreferences(current=>({...current,workModes:current.workModes.includes(mode)?current.workModes.filter(value=>value!==mode):[...current.workModes,mode]}))}
  return <><PageHeader title="Settings" subtitle="Manage your account and the preferences used to rank job recommendations."/><section className="panel settings"><h3>Profile</h3><div className="setting-row"><div className="avatar">{user?.name?.[0]}</div><div><strong>{user?.name}</strong><p>{user?.email}</p></div></div></section><section className="panel settings preferences"><h3>Job search preferences</h3><p className="muted">These preferences personalize job matching. Separate multiple values with commas.</p>{notice&&<div className="notice-box">{notice}</div>}<form className="preference-form" onSubmit={save}><label>Preferred roles<input value={preferences.preferredRoles} onChange={e=>setPreferences({...preferences,preferredRoles:e.target.value})} placeholder="Frontend Engineer, Product Analyst"/></label><label>Preferred locations<input value={preferences.preferredLocations} onChange={e=>setPreferences({...preferences,preferredLocations:e.target.value})} placeholder="Bengaluru, Remote"/></label><label>Experience level<input value={preferences.experienceLevel} onChange={e=>setPreferences({...preferences,experienceLevel:e.target.value})} placeholder="Entry level, 3+ years"/></label><label>Minimum annual salary<input type="number" min="0" value={preferences.minSalary} onChange={e=>setPreferences({...preferences,minSalary:e.target.value})}/></label><label>Employment types<input value={preferences.employmentTypes} onChange={e=>setPreferences({...preferences,employmentTypes:e.target.value})} placeholder="Full-time, Contract"/></label><div className="mode-options"><span>Work mode</span>{["remote","hybrid","onsite"].map(mode=><label key={mode}><input type="checkbox" checked={preferences.workModes.includes(mode)} onChange={()=>toggleMode(mode)}/>{mode}</label>)}</div><button className="primary">Save preferences</button></form></section><button className="danger signout-setting" onClick={onLogout}>Sign out</button></>;
}

export default function App(){
  const location=useLocation();
  const [token,setToken]=useState(localStorage.getItem("mockmate_token"));
  const [user,setUser]=useState(()=>JSON.parse(localStorage.getItem("mockmate_user")||"null"));
  useEffect(()=>{if(token)api.get("/auth/me").then(r=>{setUser(r.data);localStorage.setItem("mockmate_user",JSON.stringify(r.data))}).catch(logout)},[token]);
  function login(data){localStorage.setItem("mockmate_token",data.token);localStorage.setItem("mockmate_user",JSON.stringify(data.user));setToken(data.token);setUser(data.user)}
  function logout(){localStorage.removeItem("mockmate_token");localStorage.removeItem("mockmate_user");setToken(null);setUser(null)}
  if(!token)return location.pathname==="/" ? <Landing/> : <Login onLogin={login}/>;
  if(location.pathname==="/login"||location.pathname==="/signup")return <Navigate to="/" replace/>;
  return <Shell user={user} onLogout={logout}><Routes><Route path="/" element={<Overview user={user}/>}/><Route path="/jobs" element={<Jobs/>}/><Route path="/applications" element={<Applications/>}/><Route path="/saved" element={<SavedJobs/>}/><Route path="/resume" element={<ResumeStudio/>}/><Route path="/assistant" element={<Assistant/>}/><Route path="/analytics" element={<Analytics/>}/><Route path="/profile" element={<Profile user={user}/>}/><Route path="/settings" element={<Settings user={user} onLogout={logout}/>}/><Route path="/admin/sources" element={user?.role==="admin"?<AdminCompanies/>:<Navigate to="/" replace/>}/></Routes></Shell>;
}
