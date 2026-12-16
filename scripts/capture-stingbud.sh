set -eu
export TAKE=${1:-stingbud45} Q=3
export SHOTS='[["06-Stingbud","portrait:10:N:1.754:2.782:.941:1.044|normal",[1920]],["06-Stingbud-three","portrait:10:N:1.754:2.782:.941:1.044:0:0.68|normal",[1280]],["06-Stingbud-noBloom","portrait:10:N:1.754:2.782:.941:1.044|noBloom",[1280]],["06-Stingbud-side","portrait:10:N:1.754:2.782:.941:1.044:0:1.38|normal",[1280]],["06-Stingbud-high","portrait:10:N:1.754:2.782:.941:1.044|normal",[1280]]]'
node visual.mjs 
