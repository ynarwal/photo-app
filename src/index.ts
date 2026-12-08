const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Photos</title>
</head>
<body>
<h1>Photos</h1>
<p>Share photos from your wedding, trip or party in one place. Coming soon.</p>
</body>
</html>`;

export default {
  fetch(): Response {
    return new Response(PAGE, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  },
} satisfies ExportedHandler;
