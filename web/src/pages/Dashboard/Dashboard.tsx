import { useState, useContext } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ErrorBoundary } from "../../components/feedback/ErrorBoundary";
import { DevPanel } from "../../components/DevPanel/DevPanel";
import NavigationBar from "../../components/NavigationBar/NavigationBar";
import TopBar from "../../components/TopBar/TopBar";
import "./scss/compiled.scss";
import { userContext } from "../../App";

const Dashboard = () => {
  const [show, setShow] = useState(false);
  const user = useContext(userContext);
  const location = useLocation();

  return (
    <div className="dashboard-wrapper">
      <div className="dashboard__content">
        <div className="dashboard__content-topbar">
          <TopBar user={user} setShow={setShow} />
        </div>
        <div className="dashboard__content-navigationbar">
          <NavigationBar show={show} setShow={setShow} />
        </div>
        <div className="dashboard__content-inner">
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
          <DevPanel />
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
