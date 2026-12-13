import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge

from models.common.estimators import members, pipeline


class TemporalStack:
    def __init__(self, base, meta):
        self.base = base
        self.meta = meta

    def predict(self, x):
        return self.meta.predict(np.column_stack([model.predict(x) for model in self.base]))


def fit(x, y, times):
    # All stations share one cutoff. times refers to the target hour.
    cutoff = times.max() - pd.DateOffset(months=4)
    early = times <= cutoff
    meta_period = times > cutoff
    fitted = [pipeline(model).fit(x[early], y[early]) for _, model in members()]
    held_out = np.column_stack([model.predict(x[meta_period]) for model in fitted])
    return TemporalStack(fitted, Ridge(alpha=1.0).fit(held_out, y[meta_period]))
