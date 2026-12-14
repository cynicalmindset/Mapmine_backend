import app from "./app.js";

const PORT = Number(Bun.env.PORT || 3000);

app.listen(PORT, () => {
    console.log(`MapMine running on port ${PORT}`);
});