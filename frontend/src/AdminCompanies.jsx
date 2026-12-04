import { useEffect, useState } from "react";
import { Building2, Check, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { api } from "./api";

function messageFrom(error, fallback) {
  return error.response?.data?.message || fallback;
}

export default function AdminCompanies() {
  const [sources, setSources] = useState([]);
  const [companyName, setCompanyName] = useState("");
  const [careerPageUrl, setCareerPageUrl] = useState("");
  const [validation, setValidation] = useState(null);
  const [discoveryInput, setDiscoveryInput] = useState("");
  const [candidates, setCandidates] = useState([]);
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  async function loadSources() {
    try {
      const { data } = await api.get("/admin/company-sources");
      setSources(data);
    } catch (error) {
      setNotice(messageFrom(error, "Could not load company sources"));
    }
  }

  useEffect(() => { loadSources(); }, []);

  async function validateCompany() {
    setBusy("validate");
    setNotice("");
    try {
      const { data } = await api.post("/admin/company-sources/validate", { careerPageUrl });
      setValidation(data);
      setNotice(`${data.totalJobsFetched} active posting${data.totalJobsFetched === 1 ? "" : "s"} found`);
    } catch (error) {
      setValidation(null);
      setNotice(messageFrom(error, "Company validation failed"));
    } finally {
      setBusy("");
    }
  }

  async function addCompany(event) {
    event.preventDefault();
    setBusy("add");
    setNotice("");
    try {
      const { data } = await api.post("/admin/company-sources", { companyName, careerPageUrl });
      setNotice(`Company added. ${data.validatedPostingCount} active posting${data.validatedPostingCount === 1 ? "" : "s"} confirmed.`);
      setCompanyName("");
      setCareerPageUrl("");
      setValidation(null);
      await loadSources();
    } catch (error) {
      setNotice(messageFrom(error, "Could not add company"));
    } finally {
      setBusy("");
    }
  }

  async function discoverCompanies(event) {
    event.preventDefault();
    const urls = discoveryInput.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
    if (!urls.length) {
      setNotice("Enter one or more SmartRecruiters career-page URLs");
      return;
    }
    setBusy("discover");
    setNotice("");
    try {
      const { data } = await api.post("/admin/company-sources/discover", {
        candidates: urls.map((url) => ({ careerPageUrl: url }))
      });
      setCandidates(data.candidates);
      setNotice(`Checked ${data.candidates.length} candidate URL${data.candidates.length === 1 ? "" : "s"} against the official Posting API`);
    } catch (error) {
      setNotice(messageFrom(error, "Company discovery failed"));
    } finally {
      setBusy("");
    }
  }

  async function addDiscovered(candidate, index) {
    if (!candidate.companyName.trim()) {
      setNotice("Enter a company name obtained from a trusted source before adding this candidate");
      return;
    }
    setBusy(`candidate-${index}`);
    try {
      await api.post("/admin/company-sources", {
        companyName: candidate.companyName,
        careerPageUrl: candidate.careerPageUrl
      });
      setCandidates((items) => items.map((item, current) => current === index ? { ...item, alreadyRegistered: true } : item));
      setNotice(`${candidate.companyName} added to company sources`);
      await loadSources();
    } catch (error) {
      setNotice(messageFrom(error, "Could not add discovered company"));
    } finally {
      setBusy("");
    }
  }

  async function syncCompany(source) {
    setBusy(`sync-${source._id}`);
    setNotice("");
    try {
      const { data } = await api.post(`/admin/company-sources/${source._id}/sync`);
      setNotice(`${data.status === "partial" ? "Partial sync" : "Sync complete"}: ${data.totalJobsFetched} postings checked, ${data.added} new listings added${data.status === "partial" ? "; more postings remain" : ""}`);
      await loadSources();
    } catch (error) {
      setNotice(messageFrom(error, "Company sync failed"));
      await loadSources();
    } finally {
      setBusy("");
    }
  }

  async function setActive(source, isActive) {
    setBusy(`active-${source._id}`);
    try {
      await api.patch(`/admin/company-sources/${source._id}`, { isActive });
      setNotice(isActive ? "Company activated" : "Company deactivated");
      await loadSources();
    } catch (error) {
      setNotice(messageFrom(error, "Could not update company"));
    } finally {
      setBusy("");
    }
  }

  async function removeCompany(source) {
    setBusy(`remove-${source._id}`);
    try {
      await api.delete(`/admin/company-sources/${source._id}`);
      setNotice(`${source.companyName} deactivated`);
      await loadSources();
    } catch (error) {
      setNotice(messageFrom(error, "Could not deactivate company"));
    } finally {
      setBusy("");
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    setBusy("edit");
    try {
      await api.patch(`/admin/company-sources/${editing._id}`, {
        companyName: editing.companyName,
        careerPageUrl: editing.careerPageUrl
      });
      setEditing(null);
      setNotice("Company information updated");
      await loadSources();
    } catch (error) {
      setNotice(messageFrom(error, "Could not update company"));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <header className="page-head">
        <div><h2>SmartRecruiters company sources</h2><p>Manage verified company boards and their job-feed synchronization.</p></div>
      </header>
      {notice && <div className="notice-box" role="status">{notice}</div>}

      <section className="panel admin-panel">
        <h3>Add a company</h3>
        <p className="muted">Enter a name and SmartRecruiters career URL or identifier. The official Posting API is checked before saving.</p>
        <form className="admin-form" onSubmit={addCompany}>
          <label>Company name<input required maxLength="120" value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Company name"/></label>
          <label>Career-page URL or identifier<input required value={careerPageUrl} onChange={(event) => { setCareerPageUrl(event.target.value); setValidation(null); }} placeholder="https://careers.smartrecruiters.com/company"/></label>
          <div className="admin-actions">
            <button type="button" className="secondary" disabled={!careerPageUrl || busy === "validate"} onClick={validateCompany}>{busy === "validate" ? "Checking…" : "Validate identifier"}</button>
            <button className="primary" disabled={!validation?.isValid || busy === "add"}>{busy === "add" ? "Adding…" : "Add company"}</button>
          </div>
        </form>
        {validation?.isValid && <p className="admin-valid"><Check size={14}/> Valid identifier · {validation.totalJobsFetched} active postings</p>}
      </section>

      <section className="panel admin-panel">
        <h3>Discover company career pages</h3>
        <p className="muted">Paste URLs gathered from permitted public sources, one per line. SmartRecruiters has no global company directory; candidates are checked against its official API and are never added without admin approval.</p>
        <form className="admin-form discovery-form" onSubmit={discoverCompanies}>
          <label>SmartRecruiters career-page URLs<textarea value={discoveryInput} onChange={(event) => setDiscoveryInput(event.target.value)} placeholder={"https://careers.smartrecruiters.com/company-one\nhttps://careers.smartrecruiters.com/company-two"} rows="4"/></label>
          <button className="secondary" disabled={busy === "discover"}>{busy === "discover" ? "Validating…" : "Validate candidate URLs"}</button>
        </form>
        {candidates.map((candidate, index) => (
          <div className="candidate-row" key={`${candidate.companyIdentifier || candidate.careerPageUrl}-${index}`}>
            <div><strong>{candidate.companyIdentifier || candidate.careerPageUrl}</strong><p>{candidate.isValid ? `${candidate.totalJobsFetched} active postings found` : candidate.message}</p></div>
            {candidate.isValid && !candidate.alreadyRegistered && <>
              <input aria-label="Company name" placeholder="Company name from trusted source" value={candidate.companyName} onChange={(event) => setCandidates((items) => items.map((item, current) => current === index ? { ...item, companyName: event.target.value } : item))}/>
              <button className="secondary" disabled={busy === `candidate-${index}`} onClick={() => addDiscovered(candidate, index)}>Approve and add</button>
            </>}
            {candidate.alreadyRegistered && <span className="admin-status">Already registered</span>}
          </div>
        ))}
      </section>

      <section className="panel admin-panel">
        <div className="admin-section-head"><div><h3><Building2 size={17}/> Registered companies</h3><p className="muted">Statuses and posting totals update during scheduled or manual syncs.</p></div><button className="secondary" onClick={loadSources}>Refresh list</button></div>
        {!sources.length ? <p className="muted">No company sources registered yet.</p> : sources.map((source) => (
          <article className={`company-source-row ${source.isActive ? "" : "inactive"}`} key={source._id}>
            {editing?._id === source._id ? (
              <form className="admin-edit" onSubmit={saveEdit}>
                <label>Company name<input required maxLength="120" value={editing.companyName} onChange={(event) => setEditing({ ...editing, companyName: event.target.value })}/></label>
                <label>Career URL or identifier<input required value={editing.careerPageUrl} onChange={(event) => setEditing({ ...editing, careerPageUrl: event.target.value })}/></label>
                <button className="primary" disabled={busy === "edit"}><Check size={14}/> Save</button><button type="button" className="secondary" onClick={() => setEditing(null)}>Cancel</button>
              </form>
            ) : <>
              <div className="company-source-main">
                <div><strong>{source.companyName}</strong><a href={source.careerPageUrl} target="_blank" rel="noreferrer">{source.careerPageUrl}</a><span>{source.companyIdentifier}</span></div>
                <div className="company-source-meta">
                  <span className={`admin-status ${source.isActive ? "active" : ""}`}>{source.isActive ? "Active" : "Inactive"}</span>
                  <span>{source.lastSyncStatus || "never"} · {source.totalJobsFetched || 0} postings</span>
                  <span>Last sync: {source.lastSyncedAt ? new Date(source.lastSyncedAt).toLocaleString() : "Never"}</span>
                </div>
              </div>
              <div className="admin-actions">
                <button className="secondary" onClick={() => { setEditing({ ...source }); setNotice(""); }}><Pencil size={14}/>Edit</button>
                <button className="secondary" disabled={!source.isActive || busy === `sync-${source._id}`} onClick={() => syncCompany(source)}><RefreshCw size={14}/>{busy === `sync-${source._id}` ? "Syncing…" : "Sync now"}</button>
                <button className="secondary" disabled={busy === `active-${source._id}`} onClick={() => setActive(source, !source.isActive)}>{source.isActive ? "Deactivate" : "Activate"}</button>
                {source.isActive && <button className="danger" onClick={() => removeCompany(source)}><Trash2 size={14}/>Remove</button>}
              </div>
            </>}
          </article>
        ))}
      </section>
    </>
  );
}
