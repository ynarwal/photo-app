import { CHANGES } from "./page-layout-changes";
import { checkChange } from "./page-layout-visit";
import { test } from "./test";
import { HTTP_SERVER } from "./worker";

for (const change of CHANGES) {
  test(`${change.name} is laid out well at every size`, ({ browser }) => checkChange(browser, change, HTTP_SERVER));
}
