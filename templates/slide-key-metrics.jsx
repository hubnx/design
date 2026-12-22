<Frame name="Key metrics slide" w={1920} h={1080} flex="col" px={88} py={64} gap={36} bg="#092D32">
  <Frame name="Report" w="fill" h="hug" flex="row" gap={32} items="center">
    <Text name="Service" w="fill" size={76} font="DM Sans" weight={700} color="#F3FFF9">Eastbank Bike Share</Text>
    <Frame name="Period" w="hug" h="hug" flex="row" px={32} py={12} rounded={999} bg="#ABF5E3">
      <Text name="Month" size={36} font="DM Sans" weight={700} color="#092D32">May 2027</Text>
    </Frame>
  </Frame>
  <Frame name="Ridership ⇄" w="fill" h="fill" flex="row" gap={36}>
    <Frame name="Volume" w="fill" h="fill" flex="col" justify="center" gap={14}>
      <Rectangle name="Trips rule?" w="fill" h={6} bg="#64E8D4" />
      <Text name="Trip count" w="fill" font="Bebas Neue" size={210} lineHeight="108%" color="#64E8D4">18,420</Text>
      <Text name="Trip measure" w="fill" font="DM Sans" size={48} weight={600} color="#F3FFF9">Trips taken</Text>
      <Text name="Trip change" w="fill" font="DM Sans" size={36} color="#ABF5E3">Up 12% from April</Text>
    </Frame>
    <Frame name="Reach" w="fill" h="fill" flex="col" justify="center" gap={14}>
      <Rectangle name="Riders rule?" w="fill" h={6} bg="#A5DDFF" />
      <Text name="Rider count" w="fill" font="Bebas Neue" size={210} lineHeight="108%" color="#A5DDFF">3,070</Text>
      <Text name="Rider measure" w="fill" font="DM Sans" size={48} weight={600} color="#F3FFF9">Active riders</Text>
      <Text name="Rider change" w="fill" font="DM Sans" size={36} color="#ABF5E3">Up 8% from April</Text>
    </Frame>
    <Frame name="Frequency" w="fill" h="fill" flex="col" justify="center" gap={14}>
      <Rectangle name="Average rule?" w="fill" h={6} bg="#FFC38E" />
      <Text name="Average" w="fill" font="Bebas Neue" size={210} lineHeight="108%" color="#FFC38E">6.0</Text>
      <Text name="Average measure" w="fill" font="DM Sans" size={48} weight={600} color="#F3FFF9">Trips per rider</Text>
      <Text name="Average change" w="fill" font="DM Sans" size={36} color="#ABF5E3">Up from 5.8 in April</Text>
    </Frame>
  </Frame>
  <Text name="Source" w="fill" size={32} font="DM Sans" color="#ABF5E3">Dock records across all 24 stations · Completed trips only</Text>
</Frame>
