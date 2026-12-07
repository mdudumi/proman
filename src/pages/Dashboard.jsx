import DitorTable from "../components/DitorTable";
import useEntriesVersion from "../layout/useEntriesVersion";
import "./Dashboard.css";

// Forma Hyrëse: every entry, with its filters. New entries come from the navbar's "Shto të dhënë".
export default function Dashboard() {
  const entriesVersion = useEntriesVersion();

  return (
    <div className="main main--single">
      <div className="right right--full">
        <div className="rightBody">
          <DitorTable refreshKey={entriesVersion} />
        </div>
      </div>
    </div>
  );
}
