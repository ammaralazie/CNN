import { createNetwork, backward, forward, loadNetwork, saveNetwork } from "../DNN/app.js"
import { convolution, buildFilter, backInput, relu, normalization, maxPoolingCoolered, flattenColor, convertVector, backMaxPool, backwardScale, backwardRelu, backCov } from "./main.js";
import { loadImage } from "./loadImage.js";
import * as filters from "./utils/filters.js";
import { window } from "./main.js";
import saveFilters from "./utils/saveFilters.js";
import loadFilters from "./utils/loadFilters.js";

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

    const oldFilters = loadFilters()

    usedFilters.one = groupOne.map(f => [...f]);
    usedFilters.two = groupTwo.map(f => [...f]);

    const rgb = await loadImage(path, 14);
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

export const forwardFilter = async () => {

    const paths = [
        "./files/1.webp",
        "./files/2.jpg"
    ]// /paths

    for (const path of paths) {

        let x = await extractFeatures(path);
        vector.push(x);

    }// /for

    return vector;
}// /forwardFilter

const lossMin = 0.001;
const lossMax = 0.01;
const stableEpochs = 0.000898;

let stableCount = 0;

const startLearing = async () => {

    const lastGrads: number[][] = [];
    const hiddenLayers = [64, 16];
    const maxEpoch = 10000;
    const learningRate = 0.05;
    const targets = [0, 1];


    vector = await forwardFilter();

    const network =
        loadNetwork('./trained-dnn.json')
        ?? createNetwork([vector[0].length, ...hiddenLayers, 1]);;

    for (let epoch = 0; epoch <= maxEpoch; epoch++) {

        let epochLoss = 0;

        for (let i = 0; i < vector.length; i++) {

            forward(network, vector[i]);

            const { loss, grad } = backward(network, vector[i], targets[i], learningRate);

            epochLoss += loss;

            lastGrads[i] = [...(grad as number[])];

        }// /for

        const avgLoss = epochLoss / vector.length;

        console.log("epoch :", epoch, "loss :", avgLoss);

        if (avgLoss >= lossMin && avgLoss <= lossMax) {
            stableCount++;
        } else {
            stableCount = 0;
        }//if

        if (stableCount === stableEpochs) {

            stableCount = 0;

            backwardFilter(lastGrads);

        }// /if

    }// /for

    saveFilters(usedFilters)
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

        const backRelu2 = backwardRelu(reversMaxPool, applayedGropTwo[index])
        const dWTwo = filtersGrad(backRelu2, groupTwo, pooledOne[index], groupOne.length);

        const gradPooledOne = backInput(backRelu2, groupTwo, pooledOne[index].length, pooledOne[index][0].length, groupOne.length);
        const gradLayerOne = backMaxPool(gradPooledOne, layerOne[index], windowSize.size, windowSize.step);
        const backRelu1 = backwardRelu(gradLayerOne, applayedGropOne[index]);
        const dWOne = filtersGrad(backRelu1, groupOne, normalized[index], 3);

        sumTwo = sumTwo ? addGrids(sumTwo, dWTwo) : dWTwo;
        sumOne = sumOne ? addGrids(sumOne, dWOne) : dWOne;

    }// for

    if (sumTwo && sumOne) {

        const meanDWTwo = meanGrid(sumTwo, grads.length);
        const meanDWOne = meanGrid(sumOne, grads.length);

        const updatedGroupTwo = backCov(meanDWTwo, filterLearningRate, groupTwo);
        const updatedGroupOne = backCov(meanDWOne, filterLearningRate, groupOne);

        usedFilters.two = updatedGroupTwo
        usedFilters.one = updatedGroupOne
    }
}// /backwardFilter


const filtersGrad = (grad: number[][][], filters: number[][], input: number[][][], depth: number) => {

    const gradFilters = filters.map((_, f) =>
        grad.flatMap(row => row.map(pixel => pixel[f]))
    );

    return applyFilters(input, gradFilters, depth);

}// /filtersGrad

startLearing()