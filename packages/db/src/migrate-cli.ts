import { migrate } from "./migrate.js";

migrate()
  .then(() => {
    console.log("migrations applied");
    process.exit(0);
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
