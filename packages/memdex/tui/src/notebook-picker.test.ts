import { describe, expect, test } from "bun:test";
import {
  createNotebookPickerState,
  scrollNotebookPicker,
  setNotebookPickerItems,
} from "./notebook-picker";
import { computeNotebookPickerLayout } from "./notebook-picker-render";

describe("notebook picker", () => {
  test("uses 50-80 percent viewport modal sizing", () => {
    const layout = computeNotebookPickerLayout(200, 60);

    expect(layout.width).toBeGreaterThanOrEqual(100);
    expect(layout.width).toBeLessThanOrEqual(160);
    expect(layout.height).toBeGreaterThanOrEqual(30);
    expect(layout.height).toBeLessThanOrEqual(48);
  });

  test("scrolls notebook cards without moving active cursor", () => {
    const picker = createNotebookPickerState();
    setNotebookPickerItems(picker, Array.from({ length: 20 }, (_, index) => ({
      id: `nb-${index}`,
      title: `Notebook ${index}`,
    })));

    scrollNotebookPicker(picker, 4, 6);

    expect(picker.scroll).toBe(4);
    expect(picker.cursor).toBe(0);
  });
});
