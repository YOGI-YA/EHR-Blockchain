import "dotenv/config";
import app from "./app.js";
import { env, validateProductionConfig } from "./config/env.js";

validateProductionConfig();

app.listen(env.PORT, () => {
  console.log(`Server is running on port ${env.PORT} (${env.NODE_ENV})`);
});
