import { createCn } from "cn/config";

// The design tokens add font sizes (text-label, text-body, ...). Without this
// the class merger would read them as text colours and drop the real colour.
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [
        { text: ["label", "body", "lead", "title", "heading", "display"] },
      ],
    },
  },
});
