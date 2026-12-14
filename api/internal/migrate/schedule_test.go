package migrate_test

import (
	"strings"
	"testing"
)

func TestSeveralMealsPerSlotPerDay(t *testing.T) {
	db := freshMigratedDB(t)
	owner := seedUser(t, db, "sub-1", "craig")

	var slotID string
	if err := db.QueryRow(
		`INSERT INTO meal_slots (user_id, name, position) VALUES ($1, 'Morning', 0) RETURNING id`, owner,
	).Scan(&slotID); err != nil {
		t.Fatalf("insert slot: %v", err)
	}

	var mealOneID, mealTwoID string
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal One') RETURNING id`, owner,
	).Scan(&mealOneID); err != nil {
		t.Fatalf("insert meal one: %v", err)
	}
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal Two') RETURNING id`, owner,
	).Scan(&mealTwoID); err != nil {
		t.Fatalf("insert meal two: %v", err)
	}

	mustExec(t, db,
		`INSERT INTO scheduled_meals (user_id, scheduled_on, slot_id, meal_id, position) VALUES ($1, '2026-01-05', $2, $3, 0)`,
		owner, slotID, mealOneID)
	mustExec(t, db,
		`INSERT INTO scheduled_meals (user_id, scheduled_on, slot_id, meal_id, position) VALUES ($1, '2026-01-05', $2, $3, 1)`,
		owner, slotID, mealTwoID)
	mustFail(t, db,
		`INSERT INTO scheduled_meals (user_id, scheduled_on, slot_id, meal_id, position) VALUES ($1, '2026-01-05', $2, $3, 0)`,
		owner, slotID, mealOneID)
}

func TestSlotsAreOrderedPerUser(t *testing.T) {
	db := freshMigratedDB(t)
	userOne := seedUser(t, db, "sub-1", "craig")
	userTwo := seedUser(t, db, "sub-2", "friend")

	mustExec(t, db, `INSERT INTO meal_slots (user_id, name, position) VALUES ($1, 'Morning', 0)`, userOne)
	mustFail(t, db, `INSERT INTO meal_slots (user_id, name, position) VALUES ($1, 'Evening', 0)`, userOne)
	mustExec(t, db, `INSERT INTO meal_slots (user_id, name, position) VALUES ($1, 'Morning', 0)`, userTwo)
}

func TestCannotScheduleIntoAnotherUsersSlot(t *testing.T) {
	db := freshMigratedDB(t)
	userOne := seedUser(t, db, "sub-1", "craig")
	userTwo := seedUser(t, db, "sub-2", "friend")

	var slotID string
	if err := db.QueryRow(
		`INSERT INTO meal_slots (user_id, name, position) VALUES ($1, 'Morning', 0) RETURNING id`, userOne,
	).Scan(&slotID); err != nil {
		t.Fatalf("insert slot: %v", err)
	}

	var mealID string
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal One') RETURNING id`, userTwo,
	).Scan(&mealID); err != nil {
		t.Fatalf("insert meal: %v", err)
	}

	mustFail(t, db,
		`INSERT INTO scheduled_meals (user_id, scheduled_on, slot_id, meal_id, position) VALUES ($1, '2026-01-05', $2, $3, 0)`,
		userTwo, slotID, mealID)
}

func TestScheduleIsIndexedByUserAndDate(t *testing.T) {
	db := freshMigratedDB(t)

	rows, err := db.Query(`SELECT indexdef FROM pg_indexes WHERE tablename = 'scheduled_meals'`)
	if err != nil {
		t.Fatalf("query pg_indexes: %v", err)
	}
	defer rows.Close()

	var userAndDateIndexed bool
	for rows.Next() {
		var indexdef string
		if err := rows.Scan(&indexdef); err != nil {
			t.Fatalf("scan indexdef: %v", err)
		}
		if strings.Contains(indexdef, "(user_id, scheduled_on)") {
			userAndDateIndexed = true
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate pg_indexes: %v", err)
	}

	if !userAndDateIndexed {
		t.Error("no index on scheduled_meals (user_id, scheduled_on)")
	}
}
