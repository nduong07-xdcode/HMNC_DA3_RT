from sklearn.ensemble import VotingRegressor

from models.common.estimators import members, pipeline


def fit(x, y, times):
    return pipeline(VotingRegressor(members(), weights=[0.4, 0.35, 0.25])).fit(x, y)
