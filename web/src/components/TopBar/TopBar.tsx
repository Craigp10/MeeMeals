import React, { useContext } from "react";
import "./scss/compiled.scss";
import { windowSizeContext } from "../../App";

interface User {
  id: string;
  username: string;
  email: string;
}

type Props = {
  setShow?: (show: boolean) => void;
  user: User;
};

const TopBar = (props: Props) => {
  const windowSize = useContext(windowSizeContext);
  return (
    <div className="topbar-wrapper">
      {windowSize.width < 1024 ? (
        <>
          <div className="topbar__menu">
            <span
              className="glyphicon glyphicon-th-list"
              onClick={() => props.setShow(true)}
            ></span>
          </div>
          <div className="topbar__title">
            <span
              className="topbar__title-text"
              onClick={() => (window.location.href = window.location.origin)}
            >
              MeeMeals
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="topbar__title">
            <span
              className="topbar__title-text"
              onClick={() => (window.location.href = window.location.origin)}
            >
              MeeMeals
            </span>
          </div>
        </>
      )}
    </div>
  );
};

export default TopBar;
