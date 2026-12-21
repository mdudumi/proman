import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../auth/AuthProvider";
import { Spinner } from "../components/Loading";
import Modal from "../components/Modal";
import DitorForm from "../components/DitorForm";
import Icon from "./icons";
import { navGroupsFor, pageTitle } from "./navigation";
import "./AppLayout.css";

// Up to this width the sidebar is a drawer over the page; AppLayout.css uses the same width.
const NARROW = "(max-width: 980px)";
const subscribeNarrow = onChange => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isNarrow = () => window.matchMedia(NARROW).matches;

// On a desktop the sidebar can fold into a rail of icons, which leaves the wide tables room
// on a laptop. The choice is remembered; until there is one, the sidebar starts full only on
// screens wide enough for it and the entries table side by side.
const RAIL_KEY = "proman.sidebar";
function startsAsRail() {
  try {
    const saved = localStorage.getItem(RAIL_KEY);
    if (saved) return saved === "rail";
  } catch {
    // Storage can be off (private windows): fall back to the screen width.
  }
  return window.innerWidth < 1440;
}

/**
 * The frame around every page: the sidebar with the pages, and the navbar with the menu button,
 * the open page's title, "Shto të dhënë" and Dil.
 * "Shto të dhënë" opens the entry form here, on any page. Each save counts up `entriesVersion`,
 * which the pages read (useEntriesVersion) to reload their numbers.
 */
export default function AppLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, isOwner } = useAuth();
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow);

  const [rail, setRail] = useState(startsAsRail);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [entriesVersion, setEntriesVersion] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  const title = pageTitle(pathname);
  const outletContext = useMemo(() => ({ entriesVersion }), [entriesVersion]);
  // The rail and the drawer each belong to one kind of screen.
  const showRail = rail && !narrow;
  const showDrawer = drawerOpen && narrow;

  useEffect(() => {
    document.title = title ? `${title} · PROMAN` : "PROMAN";
  }, [title]);

  useEffect(() => {
    if (!showDrawer) return;
    const onKeyDown = event => event.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDrawer]);

  function toggleMenu() {
    if (narrow) {
      setDrawerOpen(open => !open);
      return;
    }
    const next = !rail;
    setRail(next);
    try {
      localStorage.setItem(RAIL_KEY, next ? "rail" : "full");
    } catch {
      // Not remembered, but the sidebar still folds.
    }
  }

  const closeDrawer = () => setDrawerOpen(false);

  async function handleLogout() {
    setLoggingOut(true);
    const { error } = await supabase.auth.signOut();
    setLoggingOut(false);
    if (error) {
      console.error("Logout error:", error);
      return;
    }
    navigate("/login", { replace: true });
  }

  const shellClass = ["app-shell", rail && "is-rail", showDrawer && "is-drawer-open"].filter(Boolean).join(" ");
  const menuLabel = narrow
    ? showDrawer ? "Mbyll menynë" : "Hap menynë"
    : rail ? "Hap menynë" : "Palos menynë";

  return (
    <div className={shellClass}>
      <aside id="app-sidebar" className="app-sidebar" aria-label="Menyja">
        <Link to="/" className="app-brand" onClick={closeDrawer} title={showRail ? "Paneli" : undefined}>
          <span className="app-logo" aria-hidden="true">P</span>
          <span className="app-brand-text">PROMAN</span>
        </Link>

        <nav className="app-sidenav">
          {navGroupsFor(isOwner).map((group, i) => (
            <div className="app-navgroup" key={group.label ?? i}>
              {group.label && <div className="app-navgroup-label">{group.label}</div>}
              {group.items.map(item => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className="app-navlink"
                  title={showRail ? item.label : undefined}
                  onClick={closeDrawer}
                >
                  <Icon name={item.icon} />
                  <span className="app-navlabel">{item.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {user?.email && (
          <div className="app-sidebar-user" title={user.email}>
            {user.email}
          </div>
        )}
      </aside>

      {showDrawer && <div className="app-backdrop" onClick={closeDrawer} aria-hidden="true" />}

      <div className="app-main">
        <header className="app-navbar">
          <button
            type="button"
            className="app-iconbtn"
            onClick={toggleMenu}
            aria-label={menuLabel}
            title={menuLabel}
            aria-controls="app-sidebar"
            aria-expanded={narrow ? showDrawer : !rail}
          >
            <Icon name="menu" />
          </button>

          <h1 className="app-title">{title}</h1>

          <div className="app-actions">
            <button
              type="button"
              className="app-btn app-btn--primary"
              onClick={() => setShowAdd(true)}
              aria-label="Shto të dhënë"
            >
              <Icon name="plus" />
              <span className="app-btn-label">Shto të dhënë</span>
            </button>

            <button type="button" className="app-btn" onClick={handleLogout} disabled={loggingOut}>
              {loggingOut ? <Spinner /> : <Icon name="dil" />}
              Dil
            </button>
          </div>
        </header>

        <main className="app-content">
          <Outlet context={outletContext} />
        </main>
      </div>

      {showAdd && (
        <Modal title="Shto të dhënë" onClose={() => setShowAdd(false)}>
          {/* Stays open after saving so several entries can be added in a row; the ✕ closes it. */}
          <DitorForm mode="create" onSaved={() => setEntriesVersion(n => n + 1)} />
        </Modal>
      )}
    </div>
  );
}
