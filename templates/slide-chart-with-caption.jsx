<Frame name="Chart with caption slide" w={1920} h={1080} flex="col" px={100} py={52} gap={24} bg="#E9EEFF">
  <Frame name="Heading" w="fill" h="hug" flex="col" gap={10}>
    <Text name="Source" w="fill" size={32} font="Inter" weight={600} letterSpacing="8%" color="#374994">EAST BANK BIKE WORKSHOP · 2027</Text>
    <Text name="Measure" w="fill" size={88} font="Space Grotesk" weight={700} lineHeight="112%" color="#10205C">Bikes repaired each month</Text>
  </Frame>
  <Frame name="Repairs" w="fill" h="fill" flex="row" gap={36}>
    <Frame name="March" w="fill" h="fill" flex="col" gap={10}>
      <Rectangle name="March headroom" w="fill" h="fill" grow={60} />
      <Text name="March count" w="fill" size={58} font="Space Grotesk" weight={700} color="#10205C">20</Text>
      <Rectangle name="March bar" w="fill" h="fill" grow={20} bg="#809CFF" />
      <Text name="March label" w="fill" size={36} font="Inter" weight={600} color="#10205C">Mar</Text>
    </Frame>
    <Frame name="April" w="fill" h="fill" flex="col" gap={10}>
      <Rectangle name="April headroom" w="fill" h="fill" grow={46} />
      <Text name="April count" w="fill" size={58} font="Space Grotesk" weight={700} color="#10205C">34</Text>
      <Rectangle name="April bar" w="fill" h="fill" grow={34} bg="#809CFF" />
      <Text name="April label" w="fill" size={36} font="Inter" weight={600} color="#10205C">Apr</Text>
    </Frame>
    <Frame name="May" w="fill" h="fill" flex="col" gap={10}>
      <Rectangle name="May headroom" w="fill" h="fill" grow={52} />
      <Text name="May count" w="fill" size={58} font="Space Grotesk" weight={700} color="#10205C">28</Text>
      <Rectangle name="May bar" w="fill" h="fill" grow={28} bg="#809CFF" />
      <Text name="May label" w="fill" size={36} font="Inter" weight={600} color="#10205C">May</Text>
    </Frame>
    <Frame name="June" w="fill" h="fill" flex="col" gap={10}>
      <Rectangle name="June headroom" w="fill" h="fill" grow={32} />
      <Text name="June count" w="fill" size={58} font="Space Grotesk" weight={700} color="#10205C">48</Text>
      <Rectangle name="June bar" w="fill" h="fill" grow={48} bg="#809CFF" />
      <Text name="June label" w="fill" size={36} font="Inter" weight={600} color="#10205C">Jun</Text>
    </Frame>
    <Frame name="July" w="fill" h="fill" flex="col" gap={10}>
      <Rectangle name="July headroom" w="fill" h="fill" grow={8} />
      <Text name="July count" w="fill" size={58} font="Space Grotesk" weight={700} color="#213DDD">72</Text>
      <Rectangle name="July bar" w="fill" h="fill" grow={72} bg="#213DDD" />
      <Text name="July label" w="fill" size={36} font="Inter" weight={600} color="#213DDD">Jul</Text>
    </Frame>
  </Frame>
  <Rectangle name="Baseline decoration?" w="fill" h={3} bg="#A2B3EB" />
  <Text name="Caption" w="fill" size={44} font="Inter" color="#10205C">We added a Saturday shift in July and fixed 24 more bikes than in June.</Text>
</Frame>
