import React, { useState, useEffect, useCallback } from "react";
import "./SelectionFilter.scss";
import { useSlots } from "../../slots";

type category_filter = {
  id: string;
  text: string;
  isActive: boolean;
};


interface Props {
  setCategoryFilter(id: string): void;
  setSearchFilter(searchFilter: string): void;
  categoryFilter: string;
  searchFilter: string;
}

const SelectionFilter = (props: Props) => {
  const { slots } = useSlots();
  const CATEGORY_FILTERS: category_filter[] = [
    { id: "all", text: "All", isActive: true },
    ...slots.map((slot) => ({ id: slot.id, text: slot.name, isActive: false })),
  ];
  return (
    <div className="selection-filter-wrapper">
      {CATEGORY_FILTERS.map((category: category_filter, index: number) => {
        return (
          <span
            key={index}
            className={
              props.categoryFilter == category.id
                ? "filterBtn activeCate"
                : "filterBtn"
            }
            id={category.id}
            onClick={() => props.setCategoryFilter(category.id)}
          >
            {category.text}
          </span>
        );
      })}
      <span className="glyphicon glyphicon-search">
        <input
          id="search"
          value={props.searchFilter}
          placeholder="Search by name, ingredients and tags"
          onChange={(e) => props.setSearchFilter(e.target.value)}
          autoComplete={"off"}
        />
      </span>
    </div>
  );
};

export default SelectionFilter;
