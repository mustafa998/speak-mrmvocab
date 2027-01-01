// Retired: the Pronunciation page was removed from the site, so this function no longer calls Azure.
// Past pronunciation results stay saved in the database and still show on the learner's dashboard.
Deno.serve(() => new Response("Gone", { status: 410 }));
