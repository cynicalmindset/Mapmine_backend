import {defineConfig} from "prisma/config"
import {testUrl} from "./scripts/isolate.js"
export default defineConfig({schema:"prisma/schema.prisma", migrations:{path:"prisma/migrations"},datasource:{url:testUrl}})