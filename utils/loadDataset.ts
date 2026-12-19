import { readdirSync, statSync } from "node:fs";
import { extname } from "node:path";

const imageExtensions = [".jpg", ".jpeg", ".png", ".webp"];

export const loadDataset = (root: string, fixedLabels: string[] | null = null) => {

    const folders = readdirSync(root)
        .filter(name => statSync(`${root}/${name}`).isDirectory())
        .sort();

    const labels = fixedLabels ?? folders;

    const unknown = folders.filter(folder => !labels.includes(folder));

    if (unknown.length > 0) {
        throw new Error(`Classes not in classes.json: ${unknown.join(", ")}. Delete classes.json and trained-dnn.json to retrain.`);
    }// /if

    const samples = folders.flatMap(folder =>
        readdirSync(`${root}/${folder}`)
            .filter(file => imageExtensions.includes(extname(file).toLowerCase()))
            .map(file => ({
                path: `${root}/${folder}/${file}`,
                target: labels.map(label => (label === folder ? 1 : 0))
            }))
    );

    return { labels, samples };

}// /loadDataset