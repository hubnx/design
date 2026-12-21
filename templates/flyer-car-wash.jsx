<Frame name="Car wash" w={816} h={1056} flex="col" bg="#083DA5" p={36} gap={26}>
  <Frame name="Wash day ⇄" w="fill" h="fill" flex="col" gap={22}>
    <Frame name="Team" w="fill" h="fill" flex="col" justify="center" items="center" gap={16}>
      <Text name="Host" w="fill" textAlign="center" size={30} font="Titillium Web" weight={700} letterSpacing="8%" color="#BDF7F9">BAYVIEW SWIM TEAM</Text>
      <Text name="Event" w="fill" textAlign="center" size={116} lineHeight="105%" font="Montserrat" weight={900} color="#FFFFFF">CAR WASH</Text>
      <Frame name="Shine?" w="hug" h="hug" flex="row" items="center" gap={30}>
        <Star name="Glint" points={4} innerRadius={0.32} w={54} h={54} bg="#FFEA76" />
        <Vector name="Car" w={312} h={180} bg="#BDF7F9" fillRule="evenodd" d="M16 74L1 66V48H35L51 15Q57 0 79 0H233Q255 0 261 15L277 48H311V66L296 74V166Q296 180 282 180H257Q243 180 243 166V152H69V166Q69 180 55 180H30Q16 180 16 166Z M53 64H259L238 20H74Z M43 108C43 84 79 84 79 108C79 132 43 132 43 108Z M233 108C233 84 269 84 269 108C269 132 233 132 233 108Z M107 101H205V115H107Z" />
        <Star name="Glint" points={4} innerRadius={0.32} w={54} h={54} bg="#FFEA76" />
      </Frame>
    </Frame>
    <Frame name="Drive in" w="fill" h="fill" flex="col" justify="center" gap={26} p={28} rounded={36} bg="#BDF7F9">
      <Frame name="Prices" w="fill" h="hug" flex="row" gap={16}>
        <Frame name="Cars" w="fill" h="hug" flex="col" gap={6}>
          <Text name="Car price" w="fill" textAlign="center" size={86} lineHeight="105%" font="Montserrat" weight={900} color="#083DA5">$10</Text>
          <Text name="Car type" w="fill" textAlign="center" size={30} font="Titillium Web" weight={700} color="#062459">Cars</Text>
        </Frame>
        <Rectangle name="Divider?" w={3} h="fill" bg="#66C3E0" />
        <Frame name="Trucks" w="fill" h="hug" flex="col" gap={6}>
          <Text name="Truck price" w="fill" textAlign="center" size={86} lineHeight="105%" font="Montserrat" weight={900} color="#083DA5">$15</Text>
          <Text name="Truck type" w="fill" textAlign="center" size={30} font="Titillium Web" weight={700} color="#062459">Trucks and SUVs</Text>
        </Frame>
      </Frame>
      <Frame name="Parking lot" w="fill" h="hug" flex="col" gap={6}>
        <Text name="When" w="fill" textAlign="center" size={34} font="Titillium Web" weight={700} color="#062459">Saturday, March 13 · 10 am to 3 pm</Text>
        <Text name="Where" w="fill" textAlign="center" size={26} font="Titillium Web" weight={600} color="#062459">Bayview Pool · 72 Ocean Ave, San Diego</Text>
        <Text name="Entry" w="fill" textAlign="center" size={26} font="Titillium Web" weight={600} color="#062459">Enter on Oak Street · Cash only</Text>
      </Frame>
    </Frame>
  </Frame>
  <Text name="Cause?" w="fill" textAlign="center" size={28} font="Titillium Web" weight={600} color="#FFFFFF">Help our swimmers get to the state finals!</Text>
</Frame>
