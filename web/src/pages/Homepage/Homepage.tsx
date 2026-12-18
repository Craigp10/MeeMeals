import React, { useEffect, useState, useContext } from "react";
import "./scss/compiled.scss";
import dayjs from "dayjs";
import apis from "../../api";
import { useSlots } from "../../slots";
import { userContext } from "../../App";
import { useNavigate } from "react-router-dom";

//grid structure, styling with css grid
const GRID_LAYOUT = [
  { style: { gridColumn: 2, gridRow: 1 }, text: "Sunday", isDay: true },
  { style: { gridColumn: 3, gridRow: 1 }, text: "Monday", isDay: true },
  { style: { gridColumn: 4, gridRow: 1 }, text: "Tuesday", isDay: true },
  { style: { gridColumn: 5, gridRow: 1 }, text: "Wednesday", isDay: true },
  { style: { gridColumn: 6, gridRow: 1 }, text: "Thursday", isDay: true },
  { style: { gridColumn: 7, gridRow: 1 }, text: "Friday", isDay: true },
  { style: { gridColumn: 8, gridRow: 1 }, text: "Saturday", isDay: true },
];

const generateCurrentWeek = () => {
  //Generate the current week of dates
  const week = new Array(7)
    .fill(0)
    .map((day, idx) => dayjs().day(idx).format("M/D/YYYY")); //dayjs().format("M/D/YYYY");
  return week;
};

interface User {
  id: string;
  username: string;
  email: string;
}

type meal = {
  category: string;
  date_created: string;
  description: string;
  display_name: string;
  ingredients: string[];
  instructions: string[];
  isActive: boolean;
  tags: string[];
  _id: string;
};

type weekMeal = {
  day: string;
  pulled: boolean;
  [slotId: string]: string | boolean;
};

const Home = () => {
  const [weekMeals, setWeekMeals] = useState<weekMeal[]>([]);
  const [userMeals, setUserMeals] = useState<meal[]>([]);
  const [week, setWeek] = useState<string[]>(generateCurrentWeek());
  const user = useContext<User>(userContext);
  const navigate = useNavigate();
  const { slots } = useSlots();

  useEffect(() => {
    const getCalendarWeek = async () =>
      await apis.pullCalendarWeek({ user_id: user.id, week }).then((resp) => {
        setWeekMeals(resp.data.meals);
      });

    const getUserMealsFunc = async () =>
      await apis.getUserMeals({ user_id: user.id }).then((resp) => {
        setUserMeals(resp.data.meals);
      });

    getCalendarWeek();
    getUserMealsFunc();
  }, []);

  return (
    <div className="home-wrapper">
      <div className="home__content__board">
        <div className="home__content__board-header">
          <h2>Meals for the Week!</h2>
        </div>
        <div className="home__content__board__body">
          <div className="home__content__board__body__grid">
            {[
              ...GRID_LAYOUT,
              ...slots.map((slot, i) => ({
                style: { gridColumn: 1, gridRow: i + 2 },
                text: slot.name,
                isDay: false,
              })),
            ].map((vert, idx) => {
              return vert.isDay ? (
                <div style={vert.style} className="__grid-layout-top" key={idx}>
                  <span>{vert.text}</span>
                  <span>{dayjs(week[idx]).format("M/D")}</span>
                </div>
              ) : (
                <div
                  style={vert.style}
                  className="__grid-layout-left"
                  key={idx}
                >
                  <span>{vert.text}</span>
                </div>
              );
            })}

            {weekMeals.length && userMeals.length
              ? weekMeals.map((day, idx) => {
                  return day.pulled ? (
                    <React.Fragment key={day.day}>
                      {slots.map((slot, slotIdx) => {
                        const mealId = day[slot.id];
                        const name = userMeals.filter((meal) => meal._id == mealId)[0]?.display_name;
                        return name ? (
                          <span
                            key={slot.id}
                            className="__grid-meal"
                            onClick={() => navigate("/meals", { state: { mealPreview: mealId } })}
                            style={{ gridColumn: idx + 2, gridRow: slotIdx + 2 }}
                          >
                            <p>{name}</p>
                          </span>
                        ) : null;
                      })}
                    </React.Fragment>
                  ) : null;
                })
              : null}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Home;
