import { createNetwork, backward, forward, loadNetwork, saveNetwork } from "../DNN/app.js"
import { convolution, buildFilter, backInput, relu, normalization, maxPoolingCoolered, flattenColor, convertVector, backMaxPool, backwardScale, backwardRelu, backCov } from "./main.js";
import { loadImage } from "./loadImage.js";
import * as filters from "./utils/filters.js";
import { window } from "./main.js";
import saveFilters from "./utils/saveFilters.js";
import loadFilters from "./utils/loadFilters.js";


import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadDataset } from "./utils/loadDataset.js";

const imageSize = 150;
const trainPath = "./files/train";
const labelsPath = "./classes.json";
const networkPath = "./trained-dnn.json";


const groupOne: number[][] = [
    filters.verticalGray,
    filters.horizontalGray,
    filters.edgeDetection,
    filters.sideLineVertical,
    filters.goalLineHorizontalTop,
    filters.ballRing
].map(f => [...f]);// /groupOne

const groupTwo: number[][] = [
    filters.penaltyBoxCornerTL,
    filters.penaltyBoxCornerTR,
    filters.penaltyBoxCornerBL,
    filters.penaltyBoxCornerBR,
    filters.crossJunction,
    filters.penaltySpot,
    filters.arcTopLeft,
    filters.goalPostVertical
].map(f => [...f]);// /groupTwo

const usedFilters: { one: number[][]; two: number[][] } = { one: [], two: [] };

const applyFilters = (image: number[][][], filterList: number[][], depth: number) => {

    const maps: number[][][] = [];

    for (let f = 0; f < filterList.length; f++) {
        const filter = buildFilter(filterList[f], depth);
        maps.push(convolution(image, filter));
    }

    const stacked: number[][][] = [];

    for (let i = 0; i < maps[0].length; i++) {

        const row: number[][] = [];

        for (let j = 0; j < maps[0][0].length; j++) {

            const pixel: number[] = [];

            for (let f = 0; f < maps.length; f++) {
                pixel.push(maps[f][i][j]);
            }

            row.push(pixel);

        }

        stacked.push(row);

    }

    return stacked;

}// /applyFilters

const scaleChannels = (data: number[][][]) => {

    const channels = data?.[0]?.[0]?.length;
    const maxValues: number[] = new Array(channels).fill(0);

    for (let i = 0; i < data.length; i++) {
        for (let j = 0; j < data[i].length; j++) {
            for (let c = 0; c < channels; c++) {
                if (data[i][j][c] > maxValues[c]) {
                    maxValues[c] = data[i][j][c];
                }
            }
        }
    }

    const result: number[][][] = [];

    for (let i = 0; i < data.length; i++) {

        const row: number[][] = [];

        for (let j = 0; j < data[i].length; j++) {

            const pixel: number[] = [];

            for (let c = 0; c < channels; c++) {
                pixel.push(maxValues[c] === 0 ? 0 : data[i][j][c] / maxValues[c]);
            }

            row.push(pixel);

        }

        result.push(row);

    }

    return result;

}// /scaleChannels

let applayedGropOne: number[][][][] = [];
let applayedGropTwo: number[][][][] = [];
let pooledOne: number[][][][] = [];
let pooledTwo: number[][][][] = [];
let layerOne: number[][][][] = [];
let layerTwo: number[][][][] = [];
let normalized: number[][][][] = [];
let scaled: number[][][][] = [];
let windowSize: window = {
    size: 2,
    step: 2
}// /widnowSize


const extractFeatures = async (path: string) => {

    if (usedFilters.one.length === 0) {

        const oldFilters = loadFilters() as { one: number[][]; two: number[][] } | null;

        if (oldFilters) {
            usedFilters.one = oldFilters.one.map(f => [...f]);
            usedFilters.two = oldFilters.two.map(f => [...f]);
        } else {
            usedFilters.one = groupOne.map(f => [...f]);
            usedFilters.two = groupTwo.map(f => [...f]);
        }// /if

    }// /if

    const rgb = await loadImage(path, imageSize);

    const currentNormalized = normalization(rgb);

    const currentApplayedGropOne = applyFilters(currentNormalized, usedFilters.one, 3);
    const currentLayerOne = relu(currentApplayedGropOne);
    const currentPooledOne = maxPoolingCoolered(currentLayerOne, windowSize.size, windowSize.step);

    const currentApplayedGropTwo = applyFilters(currentPooledOne, usedFilters.two, usedFilters.one.length);
    const currentLayerTwo = relu(currentApplayedGropTwo);
    const currentPooledTwo = maxPoolingCoolered(currentLayerTwo, windowSize.size, windowSize.step);

    const currentScaled = scaleChannels(currentPooledTwo);

    applayedGropOne.push(currentApplayedGropOne);
    layerOne.push(currentLayerOne);
    pooledOne.push(currentPooledOne);
    applayedGropTwo.push(currentApplayedGropTwo);
    layerTwo.push(currentLayerTwo);
    pooledTwo.push(currentPooledTwo);
    normalized.push(currentNormalized);
    scaled.push(currentScaled);

    return flattenColor(currentScaled);

}// /extractFeatures

let vector: number[][] = []

export const forwardFilter = async (paths: string[]) => {

    vector = [];
    applayedGropOne = []; layerOne = []; pooledOne = [];
    applayedGropTwo = []; layerTwo = []; pooledTwo = [];
    normalized = []; scaled = [];

    for (const path of paths) {
        vector.push(await extractFeatures(path));
    }// /for

    return vector;

}// /forwardFilter

const lossMin = 0.001;
const lossMax = 0.01;
const stableEpochs = 200;

let stableCount = 0;

const startLearing = async () => {

    const hiddenLayers = [64, 16];
    const maxEpoch = 10000;
    const learningRate = 0.05;

    const savedLabels: string[] | null = existsSync(labelsPath)
        ? JSON.parse(readFileSync(labelsPath, "utf-8"))
        : null;

    const { labels, samples } = loadDataset(trainPath, savedLabels);

    if (samples.length === 0) {
        throw new Error(`No images found in ${trainPath}`);
    }// /if

    const paths = samples.map(sample => sample.path);
    const targets = samples.map(sample => sample.target);

    console.log("classes :", labels, "images :", samples.length);

    vector = await forwardFilter(paths);

    const topology = [vector[0].length, ...hiddenLayers, labels.length];
    const saved = loadNetwork(networkPath);

    const network = saved
        && saved.inputCount === topology[0]
        && saved.layers.length === topology.length - 1
        && saved.layers.every((layer, l) => layer.length === topology[l + 1])
        ? saved
        : createNetwork(topology);

    writeFileSync(labelsPath, JSON.stringify(labels), "utf-8");

    const lastGrads: number[][] = [];
    const order = vector.map((_, i) => i);

    for (let epoch = 0; epoch <= maxEpoch; epoch++) {

        let epochLoss = 0;
        let correct = 0;

        for (let k = order.length - 1; k > 0; k--) {
            const r = Math.floor(Math.random() * (k + 1));
            [order[k], order[r]] = [order[r], order[k]];
        }// /for

        for (const i of order) {

            const output = forward(network, vector[i]);

            if (output.indexOf(Math.max(...output)) === targets[i].indexOf(1)) {
                correct++;
            }// /if

            const { loss, grad } = backward(network, vector[i], targets[i], learningRate);

            epochLoss += loss;

            lastGrads[i] = [...(grad as number[])];

        }// /for

        const avgLoss = epochLoss / vector.length;

        if (epoch % 50 === 0) {
            console.log("epoch :", epoch, "loss :", avgLoss, "accuracy :", correct / vector.length);
        }// /if

        if (avgLoss >= lossMin && avgLoss <= lossMax) {
            stableCount++;
        } else {
            stableCount = 0;
        }// /if

        if (stableCount >= stableEpochs) {

            stableCount = 0;

            backwardFilter(lastGrads);

            vector = await forwardFilter(paths);

            saveFilters(usedFilters);
            saveNetwork(network);

        }// /if

    }// /for

    saveFilters(usedFilters);
    saveNetwork(network);

}// /startLearing



const addGrids = (a: number[][][], b: number[][][]) =>
    a.map((row, i) => row.map((pixel, j) => pixel.map((v, c) => v + b[i][j][c])));

const meanGrid = (a: number[][][], count: number) =>
    a.map(row => row.map(pixel => pixel.map(v => v / count)));


/* 
    grad is a value was calculated from  the dnn
*/
export const backwardFilter = (grads: number[][]) => {

    let sumTwo: number[][][] | null = null;
    let sumOne: number[][][] | null = null;

    const rows = scaled[0].length;
    const cols = scaled?.[0]?.[0]?.length;
    const channels = scaled?.[0]?.[0]?.[0]?.length;
    const filterLearningRate = 0.05;

    for (const [index, grad] of grads.entries() as IterableIterator<[number, number[]]>) {

        const gradScaled = convertVector(grad, channels, rows, cols);
        const gradPooled = backwardScale(gradScaled, pooledTwo[index], channels);
        const reversMaxPool = backMaxPool(gradPooled, layerTwo[index], windowSize.size, windowSize.step);

        const backRelu2 = backwardRelu(reversMaxPool, applayedGropTwo[index]);
        const dWTwo = filtersGrad(backRelu2, usedFilters.two, pooledOne[index], usedFilters.one.length);

        const gradPooledOne = backInput(
            backRelu2,
            usedFilters.two,
            pooledOne[index].length,
            pooledOne[index][0].length,
            usedFilters.one.length
        );

        const gradLayerOne = backMaxPool(gradPooledOne, layerOne[index], windowSize.size, windowSize.step);
        const backRelu1 = backwardRelu(gradLayerOne, applayedGropOne[index]);
        const dWOne = filtersGrad(backRelu1, usedFilters.one, normalized[index], 3);

        sumTwo = sumTwo ? addGrids(sumTwo, dWTwo) : dWTwo;
        sumOne = sumOne ? addGrids(sumOne, dWOne) : dWOne;

    }// for

    if (sumTwo && sumOne) {

        const meanDWTwo = meanGrid(sumTwo, grads.length);
        const meanDWOne = meanGrid(sumOne, grads.length);

        const updatedGroupTwo = backCov(meanDWTwo, filterLearningRate, usedFilters.two);
        const updatedGroupOne = backCov(meanDWOne, filterLearningRate, usedFilters.one);

        usedFilters.two = updatedGroupTwo;
        usedFilters.one = updatedGroupOne;

    }// /if

}// /backwardFilter



const filtersGrad = (grad: number[][][], filters: number[][], input: number[][][], depth: number) => {

    const gradFilters = filters.map((_, f) =>
        grad.flatMap(row => row.map(pixel => pixel[f]))
    );

    return applyFilters(input, gradFilters, depth);

}// /filtersGrad

startLearing()