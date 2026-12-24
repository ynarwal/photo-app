import { PUBLIC_SCREENS } from "./page-layout-rules";
import { checkScreen } from "./page-layout-visit";
import { test } from "./test";
import { HTTP_SERVER } from "./worker";

for (const screen of PUBLIC_SCREENS) {
  test(`${screen.name} is laid out well at every size`, ({ browser }) => checkScreen(browser, screen, HTTP_SERVER));
}
