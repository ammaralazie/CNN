import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { extname } from "node:path";
import { loadNetwork, forward } from "../DNN/app.js";
import loadFilters from "./utils/loadFilters.js";
import { featuresFromImage } from "./utils/cnnForward.js";

const labelsPath = "./classes.json";
const networkPath = "./trained-dnn.json";
const imageExtensions = [".jpg", ".jpeg", ".png", ".webp"];

const loadModel = () => {

    const network = loadNetwork(networkPath);
    const filters = loadFilters() as { one: number[][]; two: number[][] } | null;

    if (!network || !filters || !existsSync(labelsPath)) {
        throw new Error("Train first: trained-dnn.json, filters or classes.json is missing.");
    }// /if

    const labels: string[] = JSON.parse(readFileSync(labelsPath, "utf-8"));

    return { network, filters, labels };

}// /loadModel

const listImages = (folder: string) => {

    const isImage = (file: string) => imageExtensions.includes(extname(file).toLowerCase());

    return readdirSync(folder).flatMap(name => {

        const path = `${folder}/${name}`;

        if (statSync(path).isDirectory()) {
            return readdirSync(path)
                .filter(isImage)
                .map(file => ({ path: `${path}/${file}`, actual: name }));
        }// /if

        return isImage(name) ? [{ path, actual: null as string | null }] : [];

    });

}// /listImages

export const predictFolder = async (folder = "./files/predict") => {

    const { network, filters, labels } = loadModel();
    const images = listImages(folder);

    if (images.length === 0) {
        throw new Error(`No images found in ${folder}`);
    }// /if

    const results = [];

    for (const image of images) {

        const vector = await featuresFromImage(image.path, filters.one, filters.two);

        if (vector.length !== network.inputCount) {
            throw new Error(`Input size ${vector.length} does not match the network (${network.inputCount}). Check imageSize.`);
        }// /if

        const output = forward(network, vector);
        const best = output.indexOf(Math.max(...output));

        results.push({
            file: image.path,
            predicted: labels[best],
            score: Number(output[best].toFixed(3)),
            outputs: labels.map((label, i) => `${label}: ${output[i].toFixed(3)}`).join(" | "),
            actual: image.actual,
            correct: image.actual === null ? null : image.actual === labels[best]
        });

    }// /for

    console.table(results);

    const known = results.filter(r => r.correct !== null);

    if (known.length > 0) {
        const hits = known.filter(r => r.correct).length;
        console.log("accuracy :", hits / known.length, `(${hits}/${known.length})`);
    }// /if

    return results;

}// /predictFolder

predictFolder(process.argv[2] ?? "./files/predict");