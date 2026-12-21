import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import dayjs from "dayjs";
import * as api from "../../api";
import { slotAccentClass, useSlots } from "../../slots";
import { daysInRange, ISO, visibleRange } from "../../lib/dates";
import { Skeleton } from "../../components/feedback/Skeleton";
import { EmptyState, QueryError } from "../../components/feedback/EmptyState";
import { errorMessage } from "../../components/feedback/errors";
import "./Homepage.scss";

// This week at a glance, read-only. Planning happens on the calendar.
const Home = () => {
  const { from, to } = visibleRange("week", dayjs().format(ISO));
  const days = daysInRange(from, to);
  const { slots, isPending: slotsPending, isError: slotsError, error: slotsErr, refetch } = useSlots();
  const meals = useQuery({ queryKey: ["meals"], queryFn: async () => (await api.listMeals()).data });
  const schedule = useQuery({ queryKey: ["schedule", from, to], queryFn: async () => (await api.getSchedule(from, to)).data });

  const names = new Map((meals.data ?? []).map((m) => [m.id, m.name]));
  const failed = slotsError ? slotsErr : meals.isError ? meals.error : schedule.isError ? schedule.error : null;

  return (
    <div className="home-page">
      <h2>Meals for the week</h2>
      {slotsPending || meals.isPending || schedule.isPending ? (
        <Skeleton rows={4} height={56} />
      ) : failed ? (
        <QueryError message={errorMessage(failed)} onRetry={() => { refetch(); meals.refetch(); schedule.refetch(); }} />
      ) : slots.length === 0 ? (
        <EmptyState title="Welcome to MeeMeals">
          Start by <Link to="/slots">adding your meal slots</Link>, then <Link to="/meals">create some meals</Link> and plan them on the <Link to="/calendar">calendar</Link>.
        </EmptyState>
      ) : (
        <div className="home-grid" style={{ gridTemplateColumns: `minmax(90px, auto) repeat(${days.length}, minmax(110px, 1fr))` }}>
          <div />
          {days.map((d) => (
            <div key={d} className="home-grid__day">
              {dayjs(d).format("ddd D")}
            </div>
          ))}
          {slots.map((slot) => (
            <div key={slot.id} className={`home-grid__slotrow ${slotAccentClass(slot.position)}`} style={{ display: "contents" }}>
              <div className="home-grid__slot">{slot.name}</div>
              {days.map((d) => (
                <div key={d} className="home-grid__cell">
                  {(schedule.data ?? [])
                    .filter((r) => r.date === d && r.slot_id === slot.id)
                    .map((r) => (
                      <span key={r.position} className="home-grid__meal">
                        {names.get(r.meal_id) ?? "…"}
                      </span>
                    ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default Home;
