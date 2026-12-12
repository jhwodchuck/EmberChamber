import { parse } from "react-native-svg";
import { inlineStyles } from "react-native-svg/css";

it("applies SVG styles only to paths matched by the selector", () => {
  const svg = parse(
    '<svg><style>path.mark { fill: red }</style>' +
      '<path id="target" class="mark" /><path id="other" /></svg>',
    inlineStyles,
  );

  const redPath = (id: string) =>
    expect.objectContaining({
      props: expect.objectContaining({
        id,
        style: expect.objectContaining({ fill: "red" }),
      }),
    });
  expect(svg?.children).toContainEqual(redPath("target"));
  expect(svg?.children).not.toContainEqual(redPath("other"));
});
