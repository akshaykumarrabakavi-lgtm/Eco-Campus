import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowLeft, ArrowRight, Bell, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight,
  CircleHelp, Clock3, Droplets, FileText, Filter, Flame, Lightbulb,
  Database, Download, MapPin, Menu, Plus, RefreshCw, Search, Send, ShieldAlert, Sparkles, Trash2,
  Users, Wrench, X, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { classifyIssue, type IssueCategory } from "@shared/issueClassification";
import { trpc } from "@/lib/trpc";

type Status = "Reported" | "In progress" | "Resolved";
type Priority = "Urgent" | "High" | "Medium" | "Low";
type Event = { label: string; time: string; note: string; done: boolean };
type Issue = {
  id: string; title: string; category: string; location: string; priority: Priority;
  status: Status; time: string; reporter: string; color: string;
  icon: "water" | "energy" | "waste" | "safety" | "other";
  description: string; building: string; hostelName: string; classroomNumber: string; imageUrl: string; history: Event[];
};
type Notice = { id: string; title: string; body: string; time: string; read: boolean; createdAt?: string };
type DatabaseRecord = { id: number; publicId: string; title: string; category: string; location: string; building: string; hostelName: string; classroomNumber: string; priority: string; status: string; reporter: string; description: string; imageUrl: string; assignedTo: string | null; createdAt: string; updatedAt: string };

const NOTICES_STORAGE_KEY = "campusly:notifications:v1";
const STATUS_STORAGE_KEY = "campusly:issue-status:v1";
const iconMap = { water: Droplets, energy: Zap, waste: Trash2, safety: ShieldAlert, other: FileText };
const navItems = ["Overview", "Issues", "Resolved issues"] as const;
const subjects = ["All subjects", "Electricity", "Water", "Waste", "Infrastructure", "General"] as const;
const campusBuildings = [
  "Main Building 1 (MB1)",
  "Main Building 2 (MB2)",
  "CLH – Central Lecture Hall",
  "LHC – Lecture Hall Complex",
  "CIV – Civil Block",
  "CLITE / C-LITE",
  "Mechanical Block (MECH)",
  "ECE – Electronics Block",
  "EEE – Electrical Block",
  "Biotechnology Block (BT)",
  "Architecture Block",
  "CSE Block",
  "DESHPANDE FOUNDATION Auditorium",
  "CENTRAL Library",
  "GYM KHANA",
  "CTIE",
  "Admission Block",
  "PARKING LOT",
  "SPORTS ARENA",
  "HOSTELS",
] as const;
const hostelNames = [
  "SAHYADRI HOSTEL",
  "NRUPATUNGA HOSTEL",
  "VINDHYA HOSTEL",
  "SARASWATI HOSTEL",
  "SHAMBHAVI HOSTEL",
  "SHALMALA HOSTEL",
  "SHARAVATI HOSTEL",
  "BVB DESHPANDE SCHOLAR HOUSE",
] as const;
type View = (typeof navItems)[number] | "Database";
type PortalMode = "entry" | "student-signin" | "admin-signin" | "student-preview";

function issueVisual(category: string) {
  if (category === "Water") return { icon: "water" as const, color: "blue" };
  if (category === "Electricity") return { icon: "energy" as const, color: "amber" };
  if (category === "Waste") return { icon: "waste" as const, color: "green" };
  if (category === "Infrastructure") return { icon: "safety" as const, color: "violet" };
  return { icon: "other" as const, color: "violet" };
}
function relativeTime(value: string) {
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}
function timelineTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}
function Brand() { return <div className="brand"><span className="brand-mark"><span/><span/><span/><span/></span><span>campusly<span className="brand-period">.</span></span></div>; }
function AppShell() {
  const [portalMode, setPortalMode] = useState<PortalMode>("entry");
  const [view, setView] = useState<View>("Overview");
  const [isReportOpen, setReportOpen] = useState(false);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [subjectFilter, setSubjectFilter] = useState<(typeof subjects)[number]>("All subjects");
  const [mobileNav, setMobileNav] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [formTitle, setFormTitle] = useState<IssueCategory | "">("");
  const [formBuilding, setFormBuilding] = useState("");
  const [formClassroomNumber, setFormClassroomNumber] = useState("");
  const [formHostelName, setFormHostelName] = useState("");
  const [showHostelPicker, setShowHostelPicker] = useState(false);
  const [formImage, setFormImage] = useState<File | null>(null);
  const [formDescription, setFormDescription] = useState("");
  const [notices, setNotices] = useState<Notice[]>([]);
  const utils = trpc.useUtils();
  const issueQuery = trpc.issues.list.useQuery(undefined, { refetchInterval: 15_000 });
  const authQuery = trpc.auth.me.useQuery();
  const createIssueMutation = trpc.issues.create.useMutation();
  const advanceIssueMutation = trpc.issues.advance.useMutation();
  const completeIssueMutation = trpc.issues.complete.useMutation();
  const logoutMutation = trpc.auth.logout.useMutation({ onSuccess: () => void authQuery.refetch() });
  const adminLoginMutation = trpc.auth.adminLogin.useMutation();
  const suggestion = useMemo(() => classifyIssue(`${formTitle} ${formDescription}`), [formTitle, formDescription]);
  const issues: Issue[] = useMemo(() => (issueQuery.data ?? []).map((record) => {
    const visual = issueVisual(record.category);
    return { ...record, time: relativeTime(record.createdAt), ...visual };
  }), [issueQuery.data]);
  const currentUser = authQuery.data;
  const isAdmin = currentUser?.role === "admin";
  const databaseRecordsQuery = trpc.issues.databaseRecords.useQuery(undefined, { enabled: isAdmin && view === "Database" });
  useEffect(() => { if (isAdmin) setPortalMode("admin-signin"); }, [isAdmin]);
  const selectedIssue = issues.find((issue) => issue.id === selectedIssueId) || null;
  const filteredIssues = useMemo(() => issues.filter((item) => `${item.title} ${item.location} ${item.id} ${item.category}`.toLowerCase().includes(search.toLowerCase()) && (filter === "All statuses" || (filter === "Waiting list" ? item.status === "Reported" : item.status === filter)) && (subjectFilter === "All subjects" || item.category === subjectFilter)), [issues, search, filter, subjectFilter]);
  const unread = notices.filter((notice) => !notice.read).length;
  const openCount = issues.filter((issue) => issue.status !== "Resolved").length;
  const resolvedCount = issues.filter((issue) => issue.status === "Resolved").length;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(NOTICES_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) setNotices(parsed.slice(0, 20) as Notice[]);
      }
    } catch { /* Ignore unavailable or malformed browser storage. */ }
  }, []);

  useEffect(() => {
    try { localStorage.setItem(NOTICES_STORAGE_KEY, JSON.stringify(notices.slice(0, 20))); }
    catch { /* Notifications still work for the current page session. */ }
  }, [notices]);

  useEffect(() => {
    if (!issueQuery.data) return;
    let previous: Record<string, Status> = {};
    try {
      const saved = localStorage.getItem(STATUS_STORAGE_KEY);
      if (saved) previous = JSON.parse(saved) as Record<string, Status>;
    } catch { /* A missing snapshot simply starts a new observation period. */ }
    const changed = issues.filter((issue) => previous[issue.id] && previous[issue.id] !== issue.status);
    if (changed.length) setNotices((items) => [...changed.map((issue) => ({
        id: `${issue.id}-${Date.now()}`,
        title: `${issue.id} updated: ${issue.status}`,
        body: `“${issue.title}” is now ${issue.status.toLowerCase()}. Open its timeline for details.`,
        time: "Just now",
        read: false,
        createdAt: new Date().toISOString(),
      })), ...items].slice(0, 20));
    try {
      localStorage.setItem(STATUS_STORAGE_KEY, JSON.stringify(Object.fromEntries(issues.map((issue) => [issue.id, issue.status]))));
    } catch { /* Polling notifications still work without local storage. */ }
  }, [issueQuery.data, issues]);

  const advanceIssue = async (issue: Issue) => {
    try {
      const result = await advanceIssueMutation.mutateAsync({ id: issue.id });
      setSelectedIssueId(null);
      await utils.issues.list.invalidate();
      toast.success(result.status === "In progress" ? "Request moved to in progress." : result.status === "Resolved" ? "Request marked resolved." : "Request reopened.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this request.");
    }
  };

  const completeIssue = async (issue: Issue) => {
    try {
      await completeIssueMutation.mutateAsync({ id: issue.id });
      setSelectedIssueId(null);
      await utils.issues.list.invalidate();
      toast.success("Work marked complete. The student view now shows this issue as resolved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not mark this request completed.");
    }
  };

  const submitReport = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formTitle || !formBuilding.trim() || !formClassroomNumber.trim() || !formDescription.trim() || !formImage || (formBuilding === "HOSTELS" && !formHostelName)) return;
    try {
      const imageDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not read the selected image."));
        reader.onerror = () => reject(new Error("Could not read the selected image."));
        reader.readAsDataURL(formImage);
      });
      const created = await createIssueMutation.mutateAsync({ category: formTitle, building: formBuilding, hostelName: formHostelName, classroomNumber: formClassroomNumber, description: formDescription, imageDataUrl });
      setNotices((current) => [{ id: `${created.id}-created`, title: `Request ${created.id} submitted`, body: "We’ll notify you when its status changes.", time: "Just now", read: false, createdAt: new Date().toISOString() }, ...current]);
      setView("Issues"); setReportOpen(false); setSelectedIssueId(created.id);
      setFormTitle(""); setFormBuilding(""); setFormHostelName(""); setFormClassroomNumber(""); setFormDescription(""); setFormImage(null); setShowHostelPicker(false);
      await utils.issues.list.invalidate();
      toast.success("Report received and saved. We’ll notify you as it progresses.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit your report.");
    }
  };

  const handleAdminLogin = async (username: string, password: string) => {
    await adminLoginMutation.mutateAsync({ username, password });
    await authQuery.refetch();
    toast.success("Signed in to the Admin portal.");
  };
  const toggleNotifications = () => {
    setShowNotifications((open) => !open);
    setNotices((current) => current.map((notice) => ({ ...notice, read: true })));
  };

  if (!isAdmin && portalMode !== "student-preview") return <SignInPage mode={portalMode} setMode={setPortalMode} onAdminLogin={handleAdminLogin} adminLoginPending={adminLoginMutation.isPending}/>;
  const backToEntry = () => { setPortalMode("entry"); setView("Overview"); if (isAdmin) logoutMutation.mutate(); };
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="sidebar-top"><Brand/><button className="mobile-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={19}/></button></div>
      <div className="campus-switch"><img className="campus-avatar campus-logo" src="/manus-storage/public/KLE-Tech-University-Logo_6a24d402.webp" alt="KLE Technological University logo"/><span className="campus-name"><b>KLE Technological University</b><small>Student campus care</small></span><ChevronDown size={15}/></div>
      <div className="nav-label">{isAdmin ? "FACILITIES PORTAL" : "STUDENT PORTAL"}</div><nav className="side-nav" aria-label="Main navigation">{navItems.map((item) => <button key={item} className={`nav-link ${view === item ? "active" : ""}`} onClick={() => { setView(item); setFilter("All statuses"); setSubjectFilter("All subjects"); setMobileNav(false); }}>{item === "Overview" ? <Activity size={18}/> : item === "Issues" ? <FileText size={18}/> : <CheckCircle2 size={18}/>}<span>{item}</span>{item === "Issues" && <span className="nav-count">{openCount}</span>}{item === "Resolved issues" && <span className="nav-count">{resolvedCount}</span>}</button>)}{isAdmin && <button className={`nav-link ${view === "Database" ? "active" : ""}`} onClick={() => { setView("Database"); setMobileNav(false); }}><Database size={18}/><span>Database</span></button>}</nav>
      <div className="sidebar-spacer"/>
      <div className="profile"><div className="profile-avatar">{currentUser ? initialsOf(currentUser.name || "Staff") : "ST"}</div><div className="profile-text"><b>{currentUser?.name || "Student"}</b><span>{isAdmin ? "Facilities administrator" : "Student reporter"}</span></div><button className="icon-button profile-more" aria-label={isAdmin ? "Sign out" : "Back to sign in"} onClick={backToEntry}><Menu size={17}/></button></div>
    </aside>
    {mobileNav && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)}/>}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left university-heading"><button className="mobile-menu icon-button" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20}/></button><img className="university-monogram university-logo" src="/manus-storage/public/KLE-Tech-University-Logo_6a24d402.webp" alt="KLE Technological University logo"/><span className="university-name">KLE Technological University</span></div>
      <div className="topbar-right">{isAdmin ? <button className="staff-access" onClick={backToEntry}>Sign out</button> : <><span className="preview-identity">Student preview · not verified</span><button className="staff-access" onClick={backToEntry}>Back to sign in</button></>}<div className="live-indicator"><span/>{issues.length} campus reports</div><div className="notification-wrap"><button className="icon-button notification-button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} onClick={toggleNotifications}><Bell size={18}/>{unread > 0 && <i/>}</button>{showNotifications && <div className="notification-popover"><div className="notification-head"><div><b>Notifications</b><span>{unread ? `${unread} unread` : "All caught up"}</span></div><button onClick={toggleNotifications} aria-label="Close notifications"><X size={15}/></button></div>{notices.length ? notices.slice(0, 5).map((notice) => <button key={notice.id} className={`notification-item ${notice.read ? "read" : "unread"}`} onClick={() => { setShowNotifications(false); const id = notice.id.match(/CS-[A-Z0-9]+/)?.[0]; if (id) { setView("Issues"); setSelectedIssueId(id); } }}><span className="notice-icon"><CheckCircle2 size={15}/></span><span><b>{notice.title}</b><small>{notice.body}</small><em>{notice.createdAt ? relativeTime(notice.createdAt) : notice.time}</em></span>{!notice.read && <i/>}</button>) : <div className="notification-empty">Your request updates will appear here.</div>}<div className="notification-foot">Updates are checked every 15 seconds and kept in this browser.</div></div>}</div><div className="top-avatar">{currentUser ? initialsOf(currentUser.name || "Staff") : "ST"}</div></div>
      </header>
      <div className="page-content">
        {!isAdmin && <div className="student-preview-note" role="status"><b>Student portal preview</b><span>This is a UI preview. Student identity has not been verified.</span></div>}
        {issueQuery.isLoading && <div className="backend-status">Loading live campus reports…</div>}
        {issueQuery.isError && <div className="backend-status error" role="alert"><span>Campus services could not be reached.</span><button onClick={() => { void issueQuery.refetch(); }}>Retry</button></div>}
        {view === "Overview" && <Overview issues={issues} isAdmin={isAdmin} openReport={() => setReportOpen(true)} openIssue={(issue) => setSelectedIssueId(issue.id)} setView={setView} openWaiting={() => { setView("Issues"); setFilter("Waiting list"); setSubjectFilter("All subjects"); setSearch(""); setMobileNav(false); }} />}
        {view === "Issues" && <IssuesPage issues={filteredIssues} allIssues={issues} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} subjectFilter={subjectFilter} setSubjectFilter={setSubjectFilter} openReport={() => setReportOpen(true)} allowReport={!isAdmin} openIssue={(issue) => setSelectedIssueId(issue.id)} />}
        {view === "Resolved issues" && <IssuesPage issues={filteredIssues.filter((issue) => issue.status === "Resolved")} allIssues={issues.filter((issue) => issue.status === "Resolved")} search={search} setSearch={setSearch} filter="All statuses" setFilter={setFilter} subjectFilter={subjectFilter} setSubjectFilter={setSubjectFilter} openReport={() => setReportOpen(true)} allowReport={!isAdmin} openIssue={(issue) => setSelectedIssueId(issue.id)} resolvedOnly />}
        {view === "Database" && isAdmin && <DatabasePage records={databaseRecordsQuery.data ?? []} isLoading={databaseRecordsQuery.isLoading} isError={databaseRecordsQuery.isError} onRefresh={() => void databaseRecordsQuery.refetch()} />}
        <footer className="footer"><span>Keeping campus running, together.</span><span><span className="footer-dot"/> Live reports · refreshes every 15 sec</span></footer>
      </div>
    </main>
    {isReportOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReportOpen(false); }}><form className="modal report-modal" onSubmit={submitReport}>
      <div className="modal-heading"><div><span className="eyebrow">CAMPUS CARE</span><h2>Report an issue</h2><p>Tell us what’s happening. We’ll route it to the right team.</p></div><button type="button" className="icon-button" aria-label="Close" onClick={() => setReportOpen(false)}><X size={20}/></button></div>
      <label className="field-label" htmlFor="report-title">Issue name</label><select id="report-title" className="text-input issue-category-select" required value={formTitle} onChange={(event) => setFormTitle(event.target.value as IssueCategory)}><option value="" disabled>Select issue type</option>{subjects.slice(1).map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select>
      <label className="field-label" htmlFor="report-building">Building</label><select id="report-building" className="text-input issue-category-select" required value={formBuilding} onChange={(event) => { const value = event.target.value; setFormBuilding(value); setFormHostelName(""); setShowHostelPicker(value === "HOSTELS"); }}><option value="" disabled>Select building</option>{campusBuildings.map((building) => <option key={building} value={building}>{building}</option>)}</select>{formBuilding === "HOSTELS" && <div className="hostel-selected"><span>{formHostelName || "Select your hostel to continue"}</span><button type="button" className="text-button" onClick={() => setShowHostelPicker(true)}>{formHostelName ? "Change" : "Choose hostel"}</button></div>}<label className="field-label" htmlFor="report-classroom">Classroom number</label><input id="report-classroom" className="text-input" required maxLength={30} placeholder="e.g. 204" value={formClassroomNumber} onChange={(event) => setFormClassroomNumber(event.target.value)}/>
      <label className="field-label" htmlFor="report-description">Add a few details</label><textarea id="report-description" required rows={4} maxLength={500} placeholder="Describe what you noticed and any immediate safety concerns…" value={formDescription} onChange={(event) => setFormDescription(event.target.value)}/>
      {(formTitle.trim().length > 3 || formDescription.trim().length > 3) && <div className="ai-suggestion"><div className="ai-orb"><Sparkles size={14}/></div><div><b>Selected issue type</b><span>{formTitle}<i> · </i>{suggestion.priority} priority</span></div><span className="suggestion-ai">AUTOMATIC SUGGESTION</span></div>}
      <label className="field-label" htmlFor="report-image">Upload an issue photo <span aria-hidden="true">*</span></label><div className="upload-zone"><input id="report-image" className="text-input" type="file" accept="image/jpeg,image/png,image/webp" required onChange={(event) => { const file = event.target.files?.[0] ?? null; if (file && (!(["image/jpeg", "image/png", "image/webp"].includes(file.type)) || file.size > 5 * 1024 * 1024)) { toast.error("Choose a JPEG, PNG, or WebP image up to 5 MB."); event.target.value = ""; setFormImage(null); return; } setFormImage(file); }}/><span><small>{formImage ? formImage.name : "Required · JPEG, PNG, or WebP · up to 5 MB"}</small></span></div>
      <div className="modal-actions"><span><CircleHelp size={15}/> For emergencies, contact campus safety directly.</span><button className="primary-button" type="submit" disabled={createIssueMutation.isPending || !formImage}><Send size={15}/>{createIssueMutation.isPending ? "Saving…" : "Submit report"}</button></div>
    </form></div>}
    {showHostelPicker && <div className="modal-backdrop hostel-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowHostelPicker(false); }}><section className="modal hostel-picker" role="dialog" aria-modal="true" aria-labelledby="hostel-picker-title"><div className="modal-heading"><div><span className="eyebrow">HOSTEL LOCATION</span><h2 id="hostel-picker-title">Choose your hostel</h2><p>Select the hostel where the issue occurred.</p></div><button type="button" className="icon-button" aria-label="Close hostel selection" onClick={() => setShowHostelPicker(false)}><X size={20}/></button></div><div className="hostel-options">{hostelNames.map((name) => <button key={name} type="button" className={`hostel-option ${formHostelName === name ? "selected" : ""}`} onClick={() => { setFormHostelName(name); setShowHostelPicker(false); }}><span>{name}</span><ChevronRight size={16}/></button>)}</div></section></div>}
    {selectedIssue && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedIssueId(null); }}><div className="modal detail-modal">
      <div className="modal-heading"><div><span className="eyebrow">REQUEST TIMELINE · {selectedIssue.id}</span><h2>{selectedIssue.title}</h2></div><button className="icon-button" aria-label="Close" onClick={() => setSelectedIssueId(null)}><X size={20}/></button></div>
      <div className="detail-chips"><span className={`category-pill ${selectedIssue.color}`}>{selectedIssue.category}</span><span className={`priority-pill ${selectedIssue.priority.toLowerCase()}`}><i/>{selectedIssue.priority} priority</span><span className={`status-pill ${selectedIssue.status.toLowerCase().replace(" ", "-")}`}>{selectedIssue.status}</span></div>
      <p className="detail-description">{selectedIssue.description}</p>{selectedIssue.imageUrl && <img className="issue-photo" src={selectedIssue.imageUrl} alt={`Photo attached to ${selectedIssue.title}`} loading="lazy"/>}<div className="detail-meta"><div><MapPin size={16}/><span><small>LOCATION</small>{selectedIssue.location}</span></div><div><Clock3 size={16}/><span><small>SUBMITTED</small>{selectedIssue.time} · {selectedIssue.reporter}</span></div></div>
        <div className="request-timeline"><div className="timeline-heading"><b>Request timeline</b><span>{selectedIssue.history.filter((event) => event.done).length} updates</span></div><div className="timeline-events">{[...selectedIssue.history, ...(selectedIssue.status === "Reported" ? [{ label: "Waiting for review", time: "Pending", note: "An administrator will review and prioritize this report.", done: false }] : selectedIssue.status === "In progress" ? [{ label: "Resolution", time: "Pending", note: "Work is underway; this request is not resolved yet.", done: false }] : [])].map((event, index) => <div key={`${event.label}-${index}`} className={`timeline-event ${event.done ? "complete" : "pending"}`}><div className="timeline-marker">{event.done ? <Check size={12}/> : <span/>}</div><div className="timeline-event-copy"><div><b>{event.label}</b><time>{timelineTime(event.time)}</time></div><p>{event.note}</p></div></div>)}</div></div>
      <div className="modal-actions"><span className="demo-note">Updates are saved to the report timeline.</span>{isAdmin ? <>{selectedIssue.status === "Reported" && <button className="secondary-button" disabled={advanceIssueMutation.isPending} onClick={() => void advanceIssue(selectedIssue)}>Start work</button>}{selectedIssue.status === "Resolved" ? <button className="primary-button" disabled={advanceIssueMutation.isPending} onClick={() => void advanceIssue(selectedIssue)}>Reopen request <ArrowRight size={15}/></button> : <button className="primary-button" disabled={completeIssueMutation.isPending} onClick={() => void completeIssue(selectedIssue)}>Work completed <CheckCircle2 size={15}/></button>}</> : <span className="demo-note">Administrators update report status here.</span>}</div>
    </div></div>}

  </div>;
}
function DatabasePage({ records, isLoading, isError, onRefresh }: { records: DatabaseRecord[]; isLoading: boolean; isError: boolean; onRefresh: () => void }) {
  const downloadCsv = () => {
    const columns: Array<[string, keyof DatabaseRecord]> = [
      ["Database ID", "id"], ["Report ID", "publicId"], ["Title", "title"], ["Category", "category"],
      ["Location", "location"], ["Building", "building"], ["Hostel", "hostelName"], ["Classroom", "classroomNumber"],
      ["Priority", "priority"], ["Status", "status"], ["Reporter", "reporter"], ["Description", "description"],
      ["Image URL", "imageUrl"], ["Assigned To", "assignedTo"], ["Created At", "createdAt"], ["Updated At", "updatedAt"],
    ];
    const cell = (value: unknown) => {
      if (value === null || value === undefined) return "";
      let text = String(value);
      if (/^[\\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const csv = [columns.map(([label]) => cell(label)).join(","), ...records.map((record) => columns.map(([, key]) => cell(record[key])).join(","))].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `campusly-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded ${records.length} report${records.length === 1 ? "" : "s"} as CSV.`);
  };
  return <>
    <PageTitle eyebrow="ADMIN · LIVE DATABASE VIEW" title="Database reports." subtitle="View the issue records currently stored in Campusly’s online database." />
    <section className="panel database-panel">
      <div className="database-toolbar"><div><b>Campus issue records</b><span>{isLoading ? "Loading records…" : `${records.length} report${records.length === 1 ? "" : "s"} in the database`}</span></div><div className="database-actions"><button className="secondary-button" onClick={onRefresh} disabled={isLoading}><RefreshCw size={14}/> Refresh</button><button className="primary-button" onClick={downloadCsv} disabled={isLoading || isError || records.length === 0}><Download size={14}/> Download CSV</button></div></div>
      {isLoading ? <div className="database-loading" role="status">Loading database reports…</div> : isError ? <div className="database-error" role="alert">Could not load database reports. Check the connection and try refreshing.</div> : records.length === 0 ? <div className="database-empty">No reports have been saved yet.</div> : <div className="database-table-wrap"><table className="database-table"><thead><tr><th>Report ID</th><th>Title</th><th>Category</th><th>Location</th><th>Priority</th><th>Status</th><th>Description</th><th>Created</th></tr></thead><tbody>{records.map((record) => <tr key={record.id}><td className="database-id">{record.publicId}</td><td>{record.title}</td><td>{record.category}</td><td>{[record.building, record.hostelName, record.classroomNumber && `Room ${record.classroomNumber}`].filter(Boolean).join(" · ") || record.location}</td><td>{record.priority}</td><td className="database-status">{record.status}</td><td className="database-description">{record.description}</td><td>{new Date(record.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div>}
    </section>
  </>;
}
function SignInPage({ mode, setMode, onAdminLogin, adminLoginPending }: { mode: PortalMode; setMode: (mode: PortalMode) => void; onAdminLogin: (username: string, password: string) => Promise<void>; adminLoginPending: boolean }) {
  const dobRef = useRef<HTMLInputElement>(null);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const submitAdminLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await onAdminLogin(adminUsername.trim(), adminPassword);
      setAdminPassword("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not sign in to the Admin portal.");
    }
  };
  const openStudentPreview = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setMode("student-preview");
  };
  return <main className="signin-page">
    <header className="signin-brand"><div className="signin-university"><img src="/manus-storage/public/KLE-Tech-University-Logo_6a24d402.webp" alt="KLE Technological University logo"/><span><b>KLE Technological University</b><small>Campus issue report</small></span></div></header>
    <section className="signin-layout"><div className="signin-intro"><span className="eyebrow">CAMPUS ISSUE REPORT</span><h1>Care for campus<br/><em>starts here.</em></h1><p>Report campus issues, follow each request, and see facilities progress from one place.</p><div className="signin-steps"><span><i>01</i> Choose your portal</span><span><i>02</i> Sign in to continue</span><span><i>03</i> Follow reports and updates</span></div></div>
      <div className="signin-card">{mode === "entry" ? <><span className="eyebrow">PORTAL ACCESS</span><h2>Choose how to continue</h2><p>Select your role</p><button className="role-choice student-choice" onClick={() => setMode("student-signin")}><span className="role-choice-icon"><Users size={20}/></span><span><b>Student</b><small>Report an issue and follow its status</small></span><ArrowRight size={18}/></button><button className="role-choice admin-choice" onClick={() => setMode("admin-signin")}><span className="role-choice-icon"><ShieldAlert size={20}/></span><span><b>Admin</b><small>Review campus reports and track resolution</small></span><ArrowRight size={18}/></button></> : mode === "student-signin" ? <form onSubmit={openStudentPreview} autoComplete="off"><button className="signin-back" type="button" onClick={() => setMode("entry")}><ArrowLeft size={15}/> All portals</button><span className="eyebrow">STUDENT PORTAL</span><h2>Student sign in</h2><p>Enter your campus details to preview the student portal.</p><label className="field-label" htmlFor="student-usn">USN</label><input id="student-usn" className="text-input" name="usn" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="text" minLength={12} maxLength={12} pattern="(?=.*[A-Za-z])(?=.*[0-9])[A-Za-z0-9]{12}" aria-describedby="student-usn-hint" title="Enter exactly 12 letters and digits. Uppercase and lowercase letters are both accepted." required/><small id="student-usn-hint" className="usn-format-hint">Exactly 12 letters and digits; uppercase and lowercase are both accepted.</small><label className="field-label" htmlFor="student-dob">Date of birth</label><div className="date-picker-field"><input id="student-dob" ref={dobRef} className="text-input" name="dateOfBirth" type="date" autoComplete="off" required/><button type="button" aria-label="Open date of birth calendar" title="Choose date from calendar" onClick={() => { const input=dobRef.current; if (!input) return; try { if (typeof input.showPicker === "function") input.showPicker(); else input.click(); } catch { input.focus(); } }}><CalendarDays size={16}/></button></div><div className="auth-setup-note" role="status"><b>Preview only—not verified</b><span>These details stay in this form and are not sent or stored. Continue opens a UI preview, not an authenticated student account.</span></div><button className="primary-button signin-submit" type="submit">Open Student portal preview <ArrowRight size={15}/></button></form> : <form onSubmit={submitAdminLogin} autoComplete="on"><button className="signin-back" type="button" onClick={() => setMode("entry")}><ArrowLeft size={15}/> All portals</button><span className="eyebrow">ADMIN PORTAL</span><h2>Admin sign in</h2><p>Demo access: any username and password will open the Admin portal.</p><label className="field-label" htmlFor="admin-username">Username</label><input id="admin-username" className="text-input" type="text" autoComplete="username" maxLength={120} required value={adminUsername} onChange={(event) => setAdminUsername(event.target.value)}/><label className="field-label" htmlFor="admin-password">Password</label><input id="admin-password" className="text-input" type="password" autoComplete="current-password" maxLength={256} required value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)}/><button className="primary-button signin-submit" type="submit" disabled={adminLoginPending}>{adminLoginPending ? "Signing in…" : "Sign in"} <ArrowRight size={15}/></button></form>}</div>
    </section><footer className="signin-footer">KLE Technological University <span/> Campus issue report</footer>
  </main>;
}
function initialsOf(name: string) { return name.split(" ").map((part) => part[0]).join(""); }
function PageTitle({ eyebrow, title, subtitle, children }: { eyebrow: string; title: React.ReactNode; subtitle: string; children?: React.ReactNode }) { return <div className="page-title-row"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{subtitle}</p></div>{children}</div>; }
function Overview({ issues, isAdmin, openReport, openIssue, setView, openWaiting }: { issues: Issue[]; isAdmin: boolean; openReport: () => void; openIssue: (issue: Issue) => void; setView: (view: View) => void; openWaiting: () => void }) {
  const open = issues.filter((issue) => issue.status !== "Resolved").length;
  const attention = issues.filter((issue) => (issue.priority === "Urgent" || issue.priority === "High") && issue.status !== "Resolved").length;
  const resolved = issues.filter((issue) => issue.status === "Resolved").length;
  const awaitingReview = issues.filter((issue) => issue.status === "Reported").length;
  const today = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date()).toUpperCase();
  return <>
    <PageTitle eyebrow={today} title={isAdmin ? <>Facilities operations. <span className="title-accent">In motion.</span></> : <>Your campus. <span className="title-accent">Your voice.</span></>} subtitle={isAdmin ? "Review campus reports, prioritize issues, and move each request through to resolution." : "Spot a problem? Report it here and follow the facilities team’s updates."}>{isAdmin ? <button className="primary-button report-cta" aria-label="Review waiting list" onClick={openWaiting}><Filter size={17}/> Review waiting list</button> : <button className="primary-button report-cta" aria-label="Report an issue" onClick={openReport}><Plus size={17}/> Report an issue</button>}</PageTitle>
    <div className="welcome-strip"><div className="welcome-symbol"><CheckCircle2 size={18}/></div><div><b>Requests are moving.</b><span>Follow each report from first review to the moment it’s resolved.</span></div><div className="strip-stat"><span>OPEN REQUESTS</span><b>{String(open).padStart(2,"0")} <small>in the queue</small></b></div><div className="strip-progress"><div><span style={{ width: `${issues.length ? (resolved / issues.length) * 100 : 0}%` }}/></div><small>{resolved} of {issues.length} requests resolved</small></div></div>
    <div className="metric-grid"><MetricCard icon={<FileText size={18}/>} label="Open requests" value={String(open).padStart(2,"0")} foot="Active campus reports" tone="blue" trend="Live queue"/><MetricCard icon={<Flame size={18}/>} label="Needs attention" value={String(attention).padStart(2,"0")} foot="High priority or urgent" tone="coral" trend="Priority queue"/><MetricCard icon={<CheckCircle2 size={18}/>} label="Resolved reports" value={String(resolved).padStart(2,"0")} foot="Completed campus requests" tone="green" trend="All time"/><MetricCard icon={<Clock3 size={18}/>} label="Awaiting review" value={String(awaitingReview).padStart(2,"0")} foot="Reports awaiting admin review" tone="teal" trend="Queue"/></div>
    <div className="content-grid single-column"><section className="panel activity-panel"><div className="panel-heading"><div><span className="eyebrow">CAMPUS REQUESTS</span><h2>Recent activity</h2></div><button className="text-button" onClick={() => setView("Issues")}>All requests <ArrowRight size={14}/></button></div><div className="issue-list compact-list">{issues.slice(0,4).map((issue) => <IssueRow key={issue.id} issue={issue} onClick={() => openIssue(issue)}/>)}</div><button className="list-footer" onClick={() => setView("Issues")}>View the full request queue <ArrowRight size={15}/></button></section>
    </div>
    <section className="bottom-banner"><div className="banner-icon"><Lightbulb size={20}/></div><div><b>Every request has a next step.</b><span>Open any report to see its timeline, current status and progress.</span></div>{!isAdmin && <button className="secondary-button" onClick={openReport}>Share an observation <ArrowRight size={15}/></button>}</section>
  </>;
}
function MetricCard({ icon, label, value, foot, tone, trend }: { icon: React.ReactNode; label: string; value: string; foot: string; tone: string; trend: string }) { return <div className={`metric-card ${tone}`}><div className="metric-top"><span className="metric-icon">{icon}</span><span className="metric-trend">{trend}</span></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-foot">{foot}</div></div>; }
function IssueRow({ issue, onClick }: { issue: Issue; onClick: () => void }) { const Icon = iconMap[issue.icon]; return <button className="issue-row" onClick={onClick}><span className={`issue-icon ${issue.color}`}><Icon size={17}/></span><span className="issue-main"><b>{issue.title}</b><span><MapPin size={12}/>{issue.location}</span></span><span className={`priority-pill ${issue.priority.toLowerCase()}`}><i/>{issue.priority}</span><span className={`status-pill ${issue.status.toLowerCase().replace(" ", "-")}`}>{issue.status}</span><span className="issue-time">{issue.time}</span><ChevronRight size={15} className="row-chevron"/></button>; }
function IssuesPage({ issues, allIssues, search, setSearch, filter, setFilter, subjectFilter, setSubjectFilter, openReport, allowReport = true, openIssue, resolvedOnly = false }: { issues: Issue[]; allIssues: Issue[]; search: string; setSearch: (value: string) => void; filter: string; setFilter: (value: string) => void; subjectFilter: (typeof subjects)[number]; setSubjectFilter: (value: (typeof subjects)[number]) => void; openReport: () => void; allowReport?: boolean; openIssue: (issue: Issue) => void; resolvedOnly?: boolean }) {
  const matchesQueue = (issue: Issue) => filter === "All statuses" || issue.status === (filter === "Waiting list" ? "Reported" : filter === "Completed" ? "Resolved" : filter);
  const matchesSearch = (issue: Issue) => `${issue.title} ${issue.location} ${issue.id} ${issue.category}`.toLowerCase().includes(search.toLowerCase());
  const eligibleIssues = allIssues.filter((issue) => matchesQueue(issue) && matchesSearch(issue));
  const visibleSubjects = ["All subjects" as const, ...subjects.slice(1).filter((subject) => eligibleIssues.some((issue) => issue.category === subject))];
  const countForStatus = (status: string) => status === "All statuses" ? allIssues.length : allIssues.filter((issue) => issue.status === (status === "Waiting list" ? "Reported" : status === "Completed" ? "Resolved" : status)).length;
  const queueTabs = [["All statuses", "All requests"], ["Waiting list", "Waiting list"], ["In progress", "Being worked on"], ["Completed", "Completed"]];
  const priorityOrder: Record<Priority, number> = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  const sortedIssues = filter === "Waiting list" ? [...issues].sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]) : issues;
  return <><PageTitle eyebrow={resolvedOnly ? "STUDENT CAMPUS CARE · COMPLETED" : "STUDENT CAMPUS CARE · REQUEST QUEUE"} title={resolvedOnly ? "Resolved issues." : "Your reports, in one place."} subtitle={resolvedOnly ? "See completed campus fixes and their resolution details." : "Browse by subject or check the waiting list to see which reports still need attention."}>{allowReport && <button className="primary-button report-cta" onClick={openReport}><Plus size={17}/> Report an issue</button>}</PageTitle>
    {!resolvedOnly && <div className="queue-tabs" role="tablist" aria-label="Request queue status">{queueTabs.map(([value, label]) => <button key={value} role="tab" aria-selected={filter === value} className={filter === value ? "selected" : ""} onClick={() => { setFilter(value); setSubjectFilter("All subjects"); }}>{label}<span>{countForStatus(value)}</span></button>)}</div>}
    <section className="panel issues-panel"><div className="subject-filter"><span className="subject-filter-label">SUBJECT</span>{visibleSubjects.map((subject) => <button key={subject} className={subjectFilter === subject ? "selected" : ""} onClick={() => setSubjectFilter(subject)}>{subject}<span>{subject === "All subjects" ? eligibleIssues.length : eligibleIssues.filter((issue) => issue.category === subject).length}</span></button>)}</div>
      <div className="issue-toolbar"><div className="search-box"><Search size={16}/><input aria-label="Search requests" placeholder="Search requests or locations..." value={search} onChange={(event) => { setSearch(event.target.value); setSubjectFilter("All subjects"); }}/>{search && <button onClick={() => { setSearch(""); setSubjectFilter("All subjects"); }} aria-label="Clear search"><X size={14}/></button>}</div><span className="queue-sorting"><Filter size={14}/> Waiting requests are ordered by priority</span></div>
      <div className="issue-list full-list">{sortedIssues.length ? sortedIssues.map((issue) => <IssueRow key={issue.id} issue={issue} onClick={() => openIssue(issue)}/>) : <div className="empty-state"><Search size={23}/><b>{resolvedOnly ? "No resolved issues yet" : "No requests in this view"}</b><span>{resolvedOnly ? "Completed reports will appear here." : "Try another subject or queue tab."}</span></div>}</div><div className="issues-footnote"><Sparkles size={14}/>{resolvedOnly ? "These reports have been completed by the campus facilities team." : "Waiting list requests are sorted by suggested priority. Choose Electricity or Water to group related reports."}</div></section>
    <div className="queue-note"><div className="queue-note-icon"><Wrench size={18}/></div><div><b>Following a report is easy.</b><span>Open any request to see its timeline, current status, and latest notification.</span></div><CircleHelp size={17}/></div></>;
}
export default function Home() { return <AppShell/>; }
