import { Duration } from "aws-cdk-lib";
import { LambdaProps } from "../../../models/stack";
import { TeamBuilderLambda } from "../../constructs/TeamBuilderLambda";
import { SITE_URL } from "../../../constants";

export default ({ props, construct }: LambdaProps) => {
	const functionName = "getGamePage";
	const { lambdaFunction } = new TeamBuilderLambda(construct, functionName, {
		functionName,
		stackProps: props,
		memorySize: 512,
		timeout: Duration.seconds(10),
		environment: {
			// Name, not a construct reference, as in getPublicTeamPage:
			// TeamBuilderWeb is created after the API, and only in production.
			webBucket: `${props.appName}-${props.deploymentType}-web`,
			siteUrl: SITE_URL,
		},
	});

	return lambdaFunction;
};
