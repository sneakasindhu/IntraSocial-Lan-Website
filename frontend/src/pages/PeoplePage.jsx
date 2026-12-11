import { useEffect, useState } from 'react';
import { ArrowLeft, Newspaper, Search, UserRoundSearch } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, getErrorMessage } from '../services/api';

export default function PeoplePage() {
  const { user } = useAuth();
  const [departments, setDepartments] = useState([]);
  const [people, setPeople] = useState([]);
  const [pendingPeople, setPendingPeople] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.get('/auth/departments')
      .then(({ data }) => { if (active) setDepartments(data.departments); })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const requests = [
      api.get('/people', { params: { search, ...(departmentId ? { departmentId } : {}) } }),
      user?.role === 'admin' ? api.get('/people/pending') : Promise.resolve({ data: { people: [] } }),
    ];
    Promise.all(requests)
      .then(([directoryResponse, pendingResponse]) => {
        if (!active) return;
        setPeople(directoryResponse.data.people);
        setPendingPeople(pendingResponse.data.people);
      })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [departmentId, refreshKey, search, user?.role]);

  async function approve(userId) {
    setBusyId(userId);
    setError('');
    try {
      await api.patch(`/people/${userId}/approve`);
      setRefreshKey((current) => current + 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusyId(null);
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    setSearch(searchInput.trim());
  }

  return (
    <main className="dashboard-layout">
      <aside className="dashboard-sidebar">
        <Link className="brand-lockup dashboard-brand" to={`/app/${user?.role}`}>
          <span className="brand-mark"><UserRoundSearch size={19} /></span>
          <span>intra<span>social</span></span>
        </Link>
        <p className="dashboard-nav-label">WORKSPACE</p>
        <nav className="dashboard-nav" aria-label="Workspace navigation">
          <Link className="dashboard-nav-link" to={`/app/${user?.role}`}> <ArrowLeft size={17} /> Dashboard</Link>
          <Link className="dashboard-nav-link active" to={`/app/${user?.role}/people`} aria-current="page"><UserRoundSearch size={17} /> People</Link>
          <Link className="dashboard-nav-link" to={`/app/${user?.role}/feed`}><Newspaper size={17} /> Social feed</Link>
        </nav>
        <div className="dashboard-sidebar-bottom">
          <span className="dashboard-user-name">{user?.fullName || user?.email}</span>
          <span className="dashboard-user-role">{user?.role?.toUpperCase()} ACCOUNT</span>
        </div>
      </aside>
      <section className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-label"><UserRoundSearch size={16} /> Employee directory</div>
          <span className="dashboard-role-badge">{user?.role?.toUpperCase()}</span>
        </header>
        <div className="dashboard-content">
          <div className="dashboard-heading">
            <div>
              <p className="dashboard-eyebrow">PEOPLE</p>
              <h1>Employee directory</h1>
              <p>Search active employee profiles and browse by department.</p>
            </div>
          </div>

          {error && <div className="message message-error dashboard-error" role="alert">{error}</div>}

          {user?.role === 'admin' && <section className="dashboard-panel people-pending-panel">
            <div className="dashboard-panel-heading">
              <span className="dashboard-panel-icon"><UserRoundSearch size={18} /></span>
              <div><h2>Pending employee registrations</h2><p>Only administrators can approve new employee accounts.</p></div>
            </div>
            {pendingPeople.length === 0
              ? <p className="people-empty">There are no pending employee registrations.</p>
              : <ul className="people-pending-list">
                {pendingPeople.map((person) => <li className="people-pending-row" key={person.id}>
                  <div className="people-person">
                    <strong>{person.fullName}</strong>
                    <span>{person.email} · {person.department || 'No department'}</span>
                  </div>
                  <button type="button" className="people-approve-button" onClick={() => approve(person.id)} disabled={busyId === person.id}>
                    {busyId === person.id ? 'Approving…' : 'Approve'}
                  </button>
                </li>)}
              </ul>}
          </section>}

          <section className="dashboard-panel people-directory-panel">
            <form className="people-toolbar" onSubmit={submitSearch}>
              <label className="people-search">
                <span className="sr-only">Search employees</span>
                <Search size={16} aria-hidden="true" />
                <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} maxLength={100} placeholder="Search name, title, or department" />
              </label>
              <label className="people-department">
                <span className="sr-only">Filter by department</span>
                <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                  <option value="">All departments</option>
                  {departments.map((department) => <option value={department.id} key={department.id}>{department.name}</option>)}
                </select>
              </label>
              <button type="submit" className="people-search-button">Search</button>
            </form>

            {loading ? <div className="dashboard-state" role="status">Loading employee directory…</div>
              : people.length === 0 ? <p className="people-empty">No active employee profiles match this search.</p>
                : <ul className="people-list">
                  {people.map((person) => <li className="people-row" key={person.id}>
                    <div className="people-avatar" aria-hidden="true">{person.fullName.slice(0, 1).toUpperCase()}</div>
                    <div className="people-person">
                      <strong>{person.fullName}</strong>
                      <span>{person.designation || 'Employee'} · {person.department || 'No department'}</span>
                    </div>
                  </li>)}
                </ul>}
          </section>
        </div>
      </section>
    </main>
  );
}
